import * as THREE from 'three';
import {
  ACTIVITY_LABEL,
  ACTIVITY_MOVES,
  activeTeam,
  awakeTeam,
  badgesForToolCalls,
  levelForStats,
  type Activity,
  type AgentState,
  type TeamMember,
} from '@agentshell/shared';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  NPCS,
  PLAYER_SPAWN,
  TILES,
  activeMap,
  clearanceOffset,
  isWalkable,
  tileToWorld,
  worldToTile,
} from './labMap.js';
import { resetStations } from './stations.js';
import { buildRoom, type BuiltRoom } from './buildRoom.js';
import { PixelPass } from './pixelPass.js';
import { FallingLeaves } from './leaves.js';
import { Billboard } from './sprites.js';
import { PERSON_ASPECT, getCastSheet } from './people.js';
import { facingFor, frameFor, type Facing, type Sheet } from './overworldSprites.js';
import { TrainerActor } from './TrainerActor.js';
import { actions, getState, live, type ViewMode } from '../state/gameStore.js';

/**
 * Owns the entire 3D scene: geometry, lighting, characters, camera, input and
 * the render loop.
 *
 * This is deliberately plain three.js rather than React Three Fiber. The scene
 * is imperative and data-driven - the server pushes agent state, actors path
 * around the lab, nothing here is really declarative - and driving three
 * directly means one loop we control, no reconciler and no dependency on a
 * container-measurement path that proved unreliable at startup. React keeps the
 * DOM overlay; `setAgents` is the only seam between them.
 */

const PLAYER_SPEED = 4.6;
const PLAYER_HEIGHT = 2.5;
const NPC_HEIGHT = 2.5;
/** How close the trainer must be to start a conversation. */
const INTERACT_RANGE = 2.1;
/**
 * Distance the trainer keeps from walls and furniture, in tiles.
 *
 * Raised from the original 0.32: sprites are billboards wider than the tile
 * they stand on and lean back toward the camera, so pressing right up against a
 * bookcase put the trainer's shoulder inside it. This is the collision half of
 * the fix; `FURNITURE_INSET` in buildRoom pulls the furniture back to meet it.
 */
const PLAYER_RADIUS = 0.42;

const CAMERA_MIN_DISTANCE = 8;
const CAMERA_MAX_DISTANCE = 60;
const CAMERA_MIN_PITCH = 0.35;
const CAMERA_MAX_PITCH = 1.45;
/** How far inside the map edges the camera target is allowed to travel. */
const CAMERA_MARGIN_X = 12;
const CAMERA_MARGIN_Z = 9;

/**
 * The over-the-shoulder rig, which wants a far shorter arm than an orbit of the
 * whole city: `CAMERA_MIN_DISTANCE` is a sensible floor for an orbit and much
 * too far away for a chase camera, so the two keep separate distances and the
 * wheel drives whichever is in use.
 */
const FOLLOW_DISTANCE = 5;
const FOLLOW_MIN_DISTANCE = 2.6;
const FOLLOW_MAX_DISTANCE = 12;
/** Where the trainer's eyes are, given a 2.5-unit sprite standing on the floor. */
const EYE_HEIGHT = 1.55;
/** Pitch at which the first-person view looks level at the horizon. */
const LEVEL_PITCH = 0.8;

/**
 * A starting orbit that frames whichever map is active. Ecruteak is half again
 * as wide as Oak's lab, and the old fixed 22 units put the camera inside the
 * town rather than above it.
 */
const orbitDistanceFor = (span: number): number =>
  clamp(span * 0.7, CAMERA_MIN_DISTANCE, CAMERA_MAX_DISTANCE);

/** F5 steps through these in order, exactly as Minecraft does. */
const VIEW_CYCLE: ViewMode[] = ['orbit', 'third', 'front', 'first'];
/** …and 1-4 pick one directly. */
const VIEW_KEYS: Record<string, ViewMode> = {
  '1': 'first',
  '2': 'third',
  '3': 'front',
  '4': 'orbit',
};

const MOVEMENT_KEYS = new Set([
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'w',
  'a',
  's',
  'd',
]);


export class LabRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pixelPass = new PixelPass();
  private readonly room: BuiltRoom;

  readonly actors = new Map<string, TrainerActor>();
  private readonly npcBillboards: Array<{
    billboard: Billboard;
    sheet: Sheet;
    facing: Facing;
    x: number;
    z: number;
  }> = [];
  private readonly player: Billboard;
  private readonly playerSheet: Sheet;
  /** Distance-based step counter, so the walk cadence matches the pace. */
  private playerWalkDistance = 0;
  private playerFacing: Facing = 'south';

  private readonly keys = new Set<string>();
  private readonly camRig = {
    yaw: 0,
    pitch: 0.8,
    distance: orbitDistanceFor(Math.max(MAP_WIDTH, MAP_HEIGHT)),
    /** The chase camera's own arm length, kept separate from the orbit's. */
    follow: FOLLOW_DISTANCE,
    targetX: 0,
    targetZ: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    spin: 0,
  };

  private viewMode: ViewMode = 'orbit';

  private playerX: number;
  private playerZ: number;
  /** The player's drawn position: `playerX`/`playerZ` held off the furniture. */
  private playerDrawX: number;
  private playerDrawZ: number;

  /** Whatever is falling on this map, if anything at all is. */
  private readonly leaves: FallingLeaves | null;
  /**
   * The point light above the chalkboard. Dim when idle, bright blue when
   * an orchestrator run is active. Updated every frame from the store.
   */
  private boardLight: THREE.PointLight | null = null;
  /** Tracks last known activeRunId so we only update the light on change. */
  private lastActiveRunId: string | null = null;

  private frame = 0;
  private lastTime = 0;
  /** Seconds since the scene was built. Drives everything that animates. */
  private elapsed = 0;
  private disposed = false;
  private readonly lookTarget = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1); // the pixel pass owns resolution, not the DPR
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Everything below is rebuilt per map, so a switch is a fresh renderer.
    resetStations();
    this.scene.background = new THREE.Color(activeMap().theme.background);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 200);

    this.room = buildRoom();
    this.scene.add(this.room.group);

    // Weather is the map's to declare. Indoors there is none, and `leaves`
    // stays null rather than the scene carrying an empty particle system.
    const falling = activeMap().falling;
    this.leaves = falling ? new FallingLeaves(falling, MAP_WIDTH, MAP_HEIGHT) : null;
    if (this.leaves) this.scene.add(this.leaves.group);
    this.addLighting();
    this.addNpcs();

    const [px, pz] = tileToWorld(PLAYER_SPAWN[0], PLAYER_SPAWN[1]);
    this.playerX = px;
    this.playerZ = pz;
    this.playerDrawX = px;
    this.playerDrawZ = pz;
    live.playerX = px;
    live.playerZ = pz;

    this.playerSheet = getCastSheet('player');
    this.player = new Billboard(this.playerSheet.texture, PLAYER_HEIGHT, PERSON_ASPECT);
    this.player.setPosition(px, pz);
    this.scene.add(this.player.group);

    // A fresh renderer (a map switch, a reload) always starts in the orbit.
    live.viewMode = this.viewMode;
    live.viewModeChangedAt = 0;

    this.pixelPass.enabled = !new URLSearchParams(location.search).has('nopixel');

    this.bindInput();

    // Coming back to a hidden tab: put everyone on their posts immediately
    // rather than replaying the walk they would have finished while away.
    this.onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      this.lastTime = performance.now();
      for (const actor of this.actors.values()) actor.snapToPosts();
    };
    document.addEventListener('visibilitychange', this.onVisibility);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  /* ---------------------------------------------------------------- */
  /* Scene setup                                                       */
  /* ---------------------------------------------------------------- */

  private addLighting(): void {
    const span = Math.max(MAP_WIDTH, MAP_HEIGHT);
    const theme = activeMap().theme;

    // Fill. The lab interior is bright and near-white in the source art; an
    // autumn afternoon outdoors wants a cool sky over warm ground instead.
    this.scene.add(
      new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, theme.hemiIntensity),
    );
    this.scene.add(new THREE.AmbientLight(0xffffff, theme.ambientIntensity));

    // Key light. Low shadow-map resolution on purpose - chunky shadows suit the
    // art style and keep silhouettes readable after downsampling.
    const key = new THREE.DirectionalLight(theme.keyColor, theme.keyIntensity);
    key.position.set(-span * 0.45, span * 0.9, -span * 0.35);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -span * 0.75;
    key.shadow.camera.right = span * 0.75;
    key.shadow.camera.top = span * 0.75;
    key.shadow.camera.bottom = -span * 0.75;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = span * 2.5;
    key.shadow.bias = -0.0015;
    key.shadow.normalBias = 0.03;
    this.scene.add(key);

    // Cool rim from the south, to separate sprites from the ground.
    const rim = new THREE.DirectionalLight(theme.rimColor, theme.rimIntensity);
    rim.position.set(span * 0.5, span * 0.35, span * 0.6);
    this.scene.add(rim);
  }

  private addNpcs(): void {
    NPCS.forEach((npc, i) => {
      const [x, z] = tileToWorld(npc.tile[0], npc.tile[1]);
      const sheet = getCastSheet(npc.cast);
      const billboard = new Billboard(sheet.texture, NPC_HEIGHT, PERSON_ASPECT);
      billboard.setPosition(x, z);
      this.scene.add(billboard.group);
      this.npcBillboards.push({ billboard, sheet, facing: npc.facing, x, z });
      live.positions.set(`npc:${i}`, { x, z, label: npc.name });
    });

    // Register the chalkboard as an interactable if it exists on this map.
    const BOARD_TILE: [number, number] = [4, 7]; // beside Oak at [6, 8]
    const boardKind = TILES[BOARD_TILE[1]]?.[BOARD_TILE[0]];
    if (boardKind === 'chalkboard') {
      const [bx, bz] = tileToWorld(BOARD_TILE[0], BOARD_TILE[1]);
      live.positions.set('npc:board', { x: bx, z: bz, label: "OAK'S BOARD" });

      // Dynamic blue point light above the board, toggled by run state.
      this.boardLight = new THREE.PointLight(0x3366ff, 0.4, 4, 2);
      this.boardLight.position.set(bx, 2.2, bz);
      this.scene.add(this.boardLight);
    }
  }

  /* ---------------------------------------------------------------- */
  /* The seam with React                                               */
  /* ---------------------------------------------------------------- */

  /**
   * Show a speech bubble on the Pokemon whose work matches the dialogue's
   * target role. The orchestrator's session IDs are `orch-<runId>-<role>`,
   * and each role maps to an activity — the same activity the Pokemon is
   * posted to.
   */
  showSpeechForRole(activity: import('@agentshell/shared').Activity): void {
    for (const actor of this.actors.values()) {
      actor.showSpeech(activity);
    }
  }

  /** Reconcile the live roster: add trainers, update existing, remove gone. */
  setAgents(agents: Map<string, AgentState>): void {
    const now = Date.now();

    for (const [id, state] of agents) {
      const existing = this.actors.get(id);
      if (existing) {
        existing.applyState(state);
        continue;
      }

      // Don't materialise a trainer for sessions that look transient — a slash
      // command or internal subprocess that appears and disappears in seconds.
      // A real session satisfies at least one of:
      //   • SessionStart hook fired (sessionOpen = true)
      //   • Has made at least one tool call
      //   • Has been alive long enough to be a genuine open terminal (5 s)
      // Transient sessions never meet any of these, so they stay invisible.
      // The roster still tracks them server-side; if they later become real
      // (a tool call arrives), the next setAgents call will create the actor.
      const isReal =
        state.sessionOpen ||
        state.stats.toolCalls > 0 ||
        now - state.stats.startedAt > 5_000;

      if (!isReal) continue;

      const actor = new TrainerActor(state);
      this.actors.set(id, actor);
      this.scene.add(actor.group);
    }

    // Remove actors only for sessions that have fully left the roster —
    // not sessions that are merely filtered above, so filtering is non-destructive.
    for (const [id, actor] of this.actors) {
      if (agents.has(id)) continue;
      this.scene.remove(actor.group);
      actor.dispose();
      this.actors.delete(id);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Loop                                                              */
  /* ---------------------------------------------------------------- */

  start(): void {
    this.lastTime = performance.now();
    const tick = (now: number): void => {
      if (this.disposed) return;
      // Clamp: a backgrounded tab can hand back a multi-second delta, which
      // would teleport everyone across the room in a single step.
      const delta = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.update(delta);
      this.pixelPass.render(this.renderer, this.scene, this.camera);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private update(delta: number): void {
    this.elapsed += delta;
    this.room.update(this.elapsed);
    this.leaves?.update(delta, this.camera);
    this.updateBoardLight();

    this.updatePlayer(delta);
    this.updateCamera(delta);

    const yaw = this.frameYaw();

    for (const actor of this.actors.values()) {
      actor.update(delta, this.camera, yaw);
    }

    for (const npc of this.npcBillboards) {
      npc.billboard.faceCamera(this.camera, npc.x, npc.z);
      // Standing NPCs still need a camera-relative frame, or they would all
      // face the same way regardless of where you view them from.
      const facing = rotateFacing(npc.facing, yaw);
      const { frame, flip } = frameFor(facing, null);
      npc.billboard.setFrame(frame, flip, npc.sheet.frameCount);
    }

    this.player.faceCamera(this.camera, this.playerDrawX, this.playerDrawZ);
  }

  private updatePlayer(delta: number): void {
    let dx = 0;
    let dz = 0;
    if (this.keys.has('arrowup') || this.keys.has('w')) dz -= 1;
    if (this.keys.has('arrowdown') || this.keys.has('s')) dz += 1;
    if (this.keys.has('arrowleft') || this.keys.has('a')) dx -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) dx += 1;

    const moving = dx !== 0 || dz !== 0;
    if (moving) {
      // Input is camera-relative: W is always away from the viewer. Without
      // this, orbiting the camera makes the controls feel inverted - and now
      // that the sprite shows which way you face, that would be glaring.
      const yaw = this.camRig.yaw;
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      const worldX = dx * cos + dz * sin;
      const worldZ = dz * cos - dx * sin;

      const length = Math.hypot(worldX, worldZ);
      const step = (PLAYER_SPEED * delta) / length;

      // Resolve each axis separately so a diagonal into a wall slides along it.
      const nextX = this.playerX + worldX * step;
      if (canStand(nextX, this.playerZ)) this.playerX = nextX;
      const nextZ = this.playerZ + worldZ * step;
      if (canStand(this.playerX, nextZ)) this.playerZ = nextZ;

      this.playerFacing = facingFor(worldX / length, worldZ / length, this.frameYaw());
      this.playerWalkDistance += PLAYER_SPEED * delta;
    } else {
      this.playerWalkDistance = 0;
    }

    // One frame change per half tile travelled.
    const phase = moving ? this.playerWalkDistance * 2 : null;
    const { frame, flip } = frameFor(this.playerFacing, phase);
    this.player.setFrame(frame, flip, this.playerSheet.frameCount);

    // Same clearance the Pokemon get: nudge the drawn sprite off anything solid
    // it is pressed against, without moving the tile it actually occupies.
    const [offsetX, offsetZ] = clearanceOffset(this.playerX, this.playerZ);
    this.playerDrawX = this.playerX + offsetX;
    this.playerDrawZ = this.playerZ + offsetZ;
    this.player.setPosition(this.playerDrawX, this.playerDrawZ);
    this.player.setLift(0);

    live.playerX = this.playerX;
    live.playerZ = this.playerZ;
    live.playerMoving = moving;

    const nearest = this.findNearest();
    live.nearbyId = nearest?.id ?? null;
    live.nearbyLabel = nearest?.label ?? null;
  }

  /**
   * Cycle, or jump straight to, a perspective.
   *
   * The three follow modes always track the trainer, so `followPlayer` - which
   * only ever meant "should the orbit chase me" - is left alone and restored
   * when the orbit comes back round.
   */
  private setViewMode(mode: ViewMode): void {
    if (mode === this.viewMode) return;
    this.viewMode = mode;
    this.player.group.visible = mode !== 'first';
    live.viewMode = mode;
    live.viewModeChangedAt = performance.now();
  }

  /**
   * The yaw billboards choose their frame from.
   *
   * Everything on the map picks a walk frame relative to where the camera is
   * (`facingFor`). In the front view the camera has swung round to look back at
   * the trainer, so that same yaw would show everyone's back to a camera
   * pointed at their face - half a turn puts it right for every sprite at once.
   */
  private frameYaw(): number {
    return this.viewMode === 'front' ? this.camRig.yaw + Math.PI : this.camRig.yaw;
  }

  private updateCamera(delta: number): void {
    const rig = this.camRig;
    rig.yaw += rig.spin * delta * 1.2;

    if (this.viewMode !== 'orbit') {
      this.updateFollowCamera();
      return;
    }

    // Clamp the follow target well inside the room. The lab is the whole world,
    // so letting the camera track the trainer to the south door would frame a
    // screenful of empty background past the wall.
    const wantX = live.followPlayer
      ? clamp(this.playerX, -MAP_WIDTH / 2 + CAMERA_MARGIN_X, MAP_WIDTH / 2 - CAMERA_MARGIN_X)
      : 0;
    const wantZ = live.followPlayer
      ? clamp(this.playerZ, -MAP_HEIGHT / 2 + CAMERA_MARGIN_Z, MAP_HEIGHT / 2 - CAMERA_MARGIN_Z)
      : 0;
    const ease = 1 - Math.pow(0.001, delta);
    rig.targetX += (wantX - rig.targetX) * ease;
    rig.targetZ += (wantZ - rig.targetZ) * ease;

    const horizontal = Math.cos(rig.pitch) * rig.distance;
    this.camera.position.set(
      rig.targetX + Math.sin(rig.yaw) * horizontal,
      Math.sin(rig.pitch) * rig.distance + 1.2,
      rig.targetZ + Math.cos(rig.yaw) * horizontal,
    );
    this.lookTarget.set(rig.targetX, 1.1, rig.targetZ);
    this.camera.lookAt(this.lookTarget);
  }

  /**
   * First person, over the shoulder, and the same rig swung round to the front.
   *
   * All three hang off the trainer's drawn position rather than the smoothed
   * orbit target: at this range any easing reads as the camera lagging behind
   * the sprite, which is worse than the camera being exactly where it should
   * be. `camRig.pitch` keeps its orbit meaning - larger is higher up and
   * looking further down - so dragging feels the same in every mode.
   */
  private updateFollowCamera(): void {
    const rig = this.camRig;
    const eyeX = this.playerDrawX;
    const eyeZ = this.playerDrawZ;

    if (this.viewMode === 'first') {
      // Stand at the trainer's eye line and look along the yaw, with the pitch
      // read as an elevation either side of level.
      const elevation = LEVEL_PITCH - rig.pitch;
      const reach = Math.cos(elevation) * 4;
      this.camera.position.set(eyeX, EYE_HEIGHT, eyeZ);
      this.lookTarget.set(
        eyeX - Math.sin(rig.yaw) * reach,
        EYE_HEIGHT + Math.sin(elevation) * 4,
        eyeZ - Math.cos(rig.yaw) * reach,
      );
      this.camera.lookAt(this.lookTarget);
      return;
    }

    // Behind by default; the front view is the same arm, half a turn round.
    const sign = this.viewMode === 'front' ? -1 : 1;
    const horizontal = Math.cos(rig.pitch) * rig.follow * sign;
    this.camera.position.set(
      eyeX + Math.sin(rig.yaw) * horizontal,
      EYE_HEIGHT + Math.sin(rig.pitch) * rig.follow,
      eyeZ + Math.cos(rig.yaw) * horizontal,
    );
    this.lookTarget.set(eyeX, EYE_HEIGHT, eyeZ);
    this.camera.lookAt(this.lookTarget);
  }

  private findNearest(): { id: string; label: string } | null {
    let best: { id: string; label: string } | null = null;
    let bestDist = INTERACT_RANGE;
    for (const [id, pos] of live.positions) {
      const d = Math.hypot(pos.x - this.playerX, pos.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        best = { id, label: pos.label };
      }
    }
    return best;
  }

  /* ---------------------------------------------------------------- */
  /* Input                                                             */
  /* ---------------------------------------------------------------- */

  private bindInput(): void {
    const canvas = this.canvas;
    const rig = this.camRig;

    this.onPointerDown = (e) => {
      rig.dragging = true;
      rig.lastX = e.clientX;
      rig.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    this.onPointerMove = (e) => {
      if (!rig.dragging) return;
      rig.yaw -= (e.clientX - rig.lastX) * 0.006;
      rig.pitch = clamp(
        rig.pitch + (e.clientY - rig.lastY) * 0.005,
        CAMERA_MIN_PITCH,
        CAMERA_MAX_PITCH,
      );
      rig.lastX = e.clientX;
      rig.lastY = e.clientY;
    };
    this.onPointerUp = (e) => {
      rig.dragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    };
    this.onWheel = (e) => {
      e.preventDefault();
      // The wheel drives whichever arm is in use. First person has none.
      if (this.viewMode === 'orbit') {
        rig.distance = clamp(
          rig.distance + e.deltaY * 0.02,
          CAMERA_MIN_DISTANCE,
          CAMERA_MAX_DISTANCE,
        );
      } else if (this.viewMode !== 'first') {
        rig.follow = clamp(
          rig.follow + e.deltaY * 0.006,
          FOLLOW_MIN_DISTANCE,
          FOLLOW_MAX_DISTANCE,
        );
      }
    };
    this.onKeyDown = (e) => {
      const key = e.key.toLowerCase();

      // While any overlay is open, don't intercept movement/interact.
      if (key === ' ' || key === 'enter') {
        const s = getState();
        // When the chalkboard is open, let xterm handle space/enter natively.
        if (s.chalkboardOpen) return;
        e.preventDefault();
        if (!s.dialogue) this.interact();
        return;
      }
      if (key === 'escape' || key === 'backspace') {
        const s = getState();
        if (s.chalkboardOpen) actions.closeChalkboard();
        else actions.closeDialogue();
        return;
      }
      if (MOVEMENT_KEYS.has(key)) {
        const s = getState();
        if (s.chalkboardOpen) return;
        e.preventDefault();
        this.keys.add(key);
        return;
      }
      // F5 cycles the perspective, 1-4 pick one. The browser's own F5 is a
      // page reload, so this one has to be taken off it explicitly.
      if (key === 'f5') {
        e.preventDefault();
        const next = (VIEW_CYCLE.indexOf(this.viewMode) + 1) % VIEW_CYCLE.length;
        this.setViewMode(VIEW_CYCLE[next]);
        return;
      }
      if (VIEW_KEYS[key]) {
        this.setViewMode(VIEW_KEYS[key]);
        return;
      }

      if (key === 'q') rig.spin = -1;
      if (key === 'e') rig.spin = 1;
      if (key === 'f') live.followPlayer = !live.followPlayer;
    };
    this.onKeyUp = (e) => {
      const key = e.key.toLowerCase();
      this.keys.delete(key);
      if (key === 'q' || key === 'e') rig.spin = 0;
    };
    this.onBlur = () => {
      this.keys.clear();
      rig.spin = 0;
      rig.dragging = false;
    };

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onPointerDown!: (e: PointerEvent) => void;
  private onPointerMove!: (e: PointerEvent) => void;
  private onPointerUp!: (e: PointerEvent) => void;
  private onWheel!: (e: WheelEvent) => void;
  private onKeyDown!: (e: KeyboardEvent) => void;
  private onKeyUp!: (e: KeyboardEvent) => void;
  private onBlur!: () => void;
  private onVisibility!: () => void;

  /**
   * Pulse the chalkboard light based on whether a run is active.
   * Dim blue at rest; bright pulsing blue while work is happening.
   */
  private updateBoardLight(): void {
    if (!this.boardLight) return;
    const { tabs } = getState();
    const activeRunId = tabs.find((t) => t.activeRunId && !t.isDone)?.activeRunId ?? null;
    if (activeRunId !== this.lastActiveRunId) {
      this.lastActiveRunId = activeRunId;
    }
    if (activeRunId) {
      // Pulse: sin wave between 2.5 and 4.5 intensity.
      this.boardLight.intensity = 3.5 + Math.sin(this.elapsed * 3.5) * 1.0;
      this.boardLight.color.set(0x3366ff);
    } else {
      // Idle: dim, slightly cooler.
      this.boardLight.intensity = 0.4;
      this.boardLight.color.set(0x2244aa);
    }
  }

  /** Talk to whoever is closest. */
  private interact(): void {
    const id = live.nearbyId;
    if (!id) return;

    if (id === 'npc:board') {
      actions.openChalkboard();
      return;
    }

    if (id.startsWith('npc:')) {
      const npc = NPCS[Number(id.slice(4))];
      if (!npc) return;
      // Prof. Oak opens the task assignment UI instead of a static line.
      if (npc.cast === 'oak') {
        actions.openChalkboard();
        return;
      }
      actions.openDialogue({ speaker: npc.name, lines: [npc.line] });
      return;
    }

    // `mon:<agentId>:<activity>` - talking to a Pokemon rather than its trainer.
    if (id.startsWith('mon:')) {
      const separator = id.lastIndexOf(':');
      const agentId = id.slice(4, separator);
      const activity = id.slice(separator + 1) as Activity;
      const owner = getState().agents.get(agentId);
      if (!owner) return;

      const member = activeTeam(owner).find((m) => m.activity === activity);
      if (!member) return;

      actions.select(agentId);
      actions.openDialogue({
        speaker: member.species.name,
        lines: monLines(owner, member),
      });
      return;
    }

    const agent = getState().agents.get(id);
    if (!agent) return;
    actions.select(id);
    actions.openDialogue({ speaker: agent.trainerClass, lines: agentLines(agent) });
  }

  /* ---------------------------------------------------------------- */
  /* Lifecycle                                                         */
  /* ---------------------------------------------------------------- */

  private resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.pixelPass.setSize(width, height);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();

    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);

    for (const actor of this.actors.values()) actor.dispose();
    this.actors.clear();
    for (const npc of this.npcBillboards) npc.billboard.dispose();
    this.npcBillboards.length = 0;
    live.positions.clear();

    this.player.dispose();
    this.room.dispose();
    this.leaves?.dispose();
    this.pixelPass.dispose();
    this.renderer.dispose();
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** World-space compass directions, as heading vectors. */
const FACING_VECTOR: Record<Facing, [number, number]> = {
  south: [0, 1],
  north: [0, -1],
  east: [1, 0],
  west: [-1, 0],
};

/** Re-resolve a fixed world-space facing for the current camera angle. */
function rotateFacing(facing: Facing, cameraYaw: number): Facing {
  const [dx, dz] = FACING_VECTOR[facing];
  return facingFor(dx, dz, cameraYaw);
}

/** True if the trainer's collision circle fits at this world position. */
function canStand(wx: number, wz: number): boolean {
  const corners: Array<[number, number]> = [
    [-PLAYER_RADIUS, -PLAYER_RADIUS],
    [PLAYER_RADIUS, -PLAYER_RADIUS],
    [-PLAYER_RADIUS, PLAYER_RADIUS],
    [PLAYER_RADIUS, PLAYER_RADIUS],
  ];
  for (const [ox, oz] of corners) {
    const [tx, ty] = worldToTile(wx + ox, wz + oz);
    if (!isWalkable(tx, ty)) return false;
  }
  return true;
}

/** What a Pokemon says when you walk up to it. */
function monLines(owner: AgentState, member: TeamMember): string[] {
  const name = member.species.name;
  const moves = listMoves(member.activity);
  const trainer = owner.isPrimary ? 'the CHAMPION' : `a ${owner.trainerClass}`;

  if (!member.awake) {
    return [
      `${name} is fast asleep at its post… Zzz…`,
      `It isn't needed right now, so it's taking a nap.`,
      `${name}'s moves are ${moves}.`,
      `It belongs to ${trainer}, working on ${owner.projectName}.`,
    ];
  }

  const lines = [`${name} ${ACTIVITY_LABEL[member.activity]}!`];

  if (owner.currentTarget && owner.activity === member.activity) {
    lines.push(`It's working on ${owner.currentTarget} right now.`);
  }

  const lastMove = owner.recent.find((e) => e.activity === member.activity);
  if (lastMove) {
    lines.push(
      lastMove.target
        ? `It just used ${lastMove.tool.toUpperCase()} on ${lastMove.target}!`
        : `It just used ${lastMove.tool.toUpperCase()}!`,
    );
  }

  lines.push(`${name}'s moves are ${moves}.`);
  lines.push(`It belongs to ${trainer}, working on ${owner.projectName}.`);
  return lines;
}

/** "READ, GREP and GLOB" */
function listMoves(activity: Activity): string {
  const moves = ACTIVITY_MOVES[activity] ?? [];
  if (moves.length <= 1) return moves[0] ?? 'nothing much';
  return `${moves.slice(0, -1).join(', ')} and ${moves[moves.length - 1]}`;
}

function agentLines(agent: AgentState): string[] {
  const level = levelForStats(agent.stats.toolCalls);
  const badges = badgesForToolCalls(agent.stats.toolCalls);
  const working = awakeTeam(agent);

  const lines: string[] = [
    agent.isPrimary
      ? `I'm the CHAMPION here (Lv. ${level}), working on ${agent.projectName}.`
      : `I'm a ${agent.trainerClass} (Lv. ${level}), working on ${agent.projectName}.`,
  ];

  if (working.length === 0) {
    lines.push('The whole team is napping at their posts. Nothing to do right now!');
  } else {
    lines.push(
      `${working.map((m) => m.species.name).join(', ')} ${working.length === 1 ? 'is' : 'are'} on the job.`,
    );
    const lead = working[0];
    lines.push(
      agent.currentTarget
        ? `My ${lead.species.name} ${ACTIVITY_LABEL[lead.activity]} — ${agent.currentTarget}.`
        : `My ${lead.species.name} ${ACTIVITY_LABEL[lead.activity]}.`,
    );
  }

  lines.push(
    `${agent.stats.toolCalls} moves used, ${agent.stats.filesEdited} files edited, ${badges} badge${badges === 1 ? '' : 's'} earned.`,
  );

  if (agent.helpers > 0) {
    lines.push(
      `My SQUIRTLE has called in ${agent.helpers} helper${agent.helpers === 1 ? '' : 's'}!`,
    );
  }

  const recent = agent.recent
    .slice(0, 3)
    .map((e) => e.tool)
    .join(', ');
  if (recent) lines.push(`Recently: ${recent}.`);

  return lines;
}
