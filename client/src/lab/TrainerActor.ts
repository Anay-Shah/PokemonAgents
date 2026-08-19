import * as THREE from 'three';
import { activeTeam, type AgentState, type Activity } from '@pokelab/shared';
import { isWalkable, tileToWorld, worldToTile } from './labMap.js';
import { findPath, type Tile } from './pathfinding.js';
import { claimHome, claimSlot, releaseAllSlots, releaseHome, releaseSlot } from './stations.js';
import { pokemonWalkerTexture } from './pokemonTextures.js';
import {
  Billboard,
  getAlertTexture,
  getMarkerTexture,
  getSleepTexture,
} from './sprites.js';
import { getTrainerSheet, PERSON_ASPECT } from './people.js';
import {
  WALKER_FRAME_COUNT,
  facingFor,
  frameFor,
  walkerFrameFor,
  type Facing,
  type Sheet,
} from './overworldSprites.js';
import { live } from '../state/gameStore.js';

/**
 * One Claude Code session, drawn as a trainer with its party on the field.
 *
 * The trainer holds a fixed spot and keeps six Pokemon out, one per kind of
 * work, each posted at the station it belongs to. The one whose work is
 * happening right now is awake; the rest doze with a Zzz over their heads. A
 * seventh, Squirtle, is withdrawn from the PC only while a subagent is running.
 *
 * Each Pokemon is individually interactive - walk up and it tells you what it
 * is doing, or what it knows if it is asleep.
 */

/** Tiles per second for a Pokemon marching to its station. */
const MON_SPEED = 3.4;
/** Slower amble for pottering about at the station once it has arrived. */
const MON_STROLL_SPEED = 1.5;
const TRAINER_HEIGHT = 2.5;
/**
 * Matches the trainer height on purpose: an HGSS follower frame is 32px tall,
 * the same as a trainer frame, and each creature is drawn at its own scale
 * within that. Sharing the frame height therefore reproduces the game's own
 * relative sizes - a Pikachu comes out small and a Blastoise large, for free.
 */
const MON_HEIGHT = 2.5;
/** Send-out and recall animation lengths, in seconds. */
const SEND_TIME = 0.35;
const RECALL_TIME = 0.28;
/** How dim a sleeping Pokemon looks, so awake ones read as the active ones. */
const ASLEEP_TINT = 0.72;

/** Sprite frames per tile travelled. Sets the walk cadence for every speed. */
const STEPS_PER_TILE = 4;

/** How far from its post a working Pokemon will wander, in tiles. */
const WANDER_RADIUS = 2;
/** Gap between one wander and the next, in milliseconds. */
const WANDER_MIN_MS = 900;
const WANDER_MAX_MS = 3200;

interface Mon {
  activity: Activity;
  billboard: Billboard;
  sleep: THREE.Mesh;
  x: number;
  z: number;
  path: Tile[];
  /** The station tile this Pokemon is assigned to and returns to when idle. */
  post: Tile;
  /** Timestamp of the next wander while working. */
  wanderAt: number;
  /** True while ambling around the station rather than travelling to it. */
  strolling: boolean;
  walkPhase: number;
  idlePhase: number;
  hopPhase: number;
  sendT: number;
  recallT: number;
  recalling: boolean;
  awake: boolean;
  /** Which way it is drawn, held between moves so it does not snap back. */
  facing: Facing;
}

export class TrainerActor {
  readonly group = new THREE.Group();

  private readonly trainer: Billboard;
  private readonly trainerSheet: Sheet;
  /** Which way the trainer stands in world space, before camera adjustment. */
  private readonly facing: Facing = 'south';
  private readonly marker: THREE.Mesh;
  private readonly alert: THREE.Mesh;

  private readonly homeX: number;
  private readonly homeZ: number;

  /** Pokemon on the field, keyed by the work they are posted to. */
  private readonly mons = new Map<Activity, Mon>();
  /** Kept until their recall animation finishes, then dropped. */
  private retiring: Mon[] = [];

  private markerPhase = Math.random() * Math.PI * 2;

  constructor(private agent: AgentState) {
    const home = claimHome(agent.id);
    [this.homeX, this.homeZ] = tileToWorld(home[0], home[1]);

    this.trainerSheet = getTrainerSheet(agent.trainerLook);
    this.trainer = new Billboard(this.trainerSheet.texture, TRAINER_HEIGHT, PERSON_ASPECT);
    this.group.position.set(this.homeX, 0, this.homeZ);
    this.group.add(this.trainer.group);

    this.marker = makeOverheadSprite(getMarkerTexture(), 0.7);
    this.marker.position.y = TRAINER_HEIGHT + 0.75;
    this.group.add(this.marker);

    this.alert = makeOverheadSprite(getAlertTexture(), 0.6);
    this.alert.position.y = TRAINER_HEIGHT + 0.75;
    this.alert.visible = false;
    this.group.add(this.alert);

    live.positions.set(agent.id, {
      x: this.homeX,
      z: this.homeZ,
      label: `${agent.trainerClass} (${agent.projectName})`,
    });

    this.applyState(agent);
  }

  get id(): string {
    return this.agent.id;
  }

  applyState(agent: AgentState): void {
    this.agent = agent;
    this.alert.visible = agent.activity === 'waiting';
    this.trainer.setOpacity(agent.status === 'ended' ? 0.35 : 1);

    const team = activeTeam(agent);
    const wanted = new Set<Activity>();

    for (const member of team) {
      wanted.add(member.activity);
      const mon = this.mons.get(member.activity);
      if (mon) {
        mon.awake = member.awake;
      } else {
        this.sendOut(member.activity, member.awake);
      }
    }

    // Only Squirtle ever leaves - the six-strong party stays posted.
    for (const activity of [...this.mons.keys()]) {
      if (!wanted.has(activity)) this.recall(activity);
    }
  }

  private sendOut(activity: Activity, awake: boolean): void {
    const species = activeTeam(this.agent).find((m) => m.activity === activity)?.species;
    if (!species) return;

    // Walker sheets are square frames, so the billboard aspect is 1.
    const billboard = new Billboard(pokemonWalkerTexture(species.dex), MON_HEIGHT, 1);
    billboard.setScale(0.001);
    this.group.add(billboard.group);

    const sleep = makeOverheadSprite(getSleepTexture(), 0.5);
    sleep.position.y = MON_HEIGHT + 0.35;
    sleep.visible = false;
    this.group.add(sleep);

    const from = worldToTile(this.homeX, this.homeZ);
    const slot = claimSlot(this.slotOwner(activity), activity, from);

    this.mons.set(activity, {
      activity,
      billboard,
      sleep,
      x: this.homeX,
      z: this.homeZ,
      path: slot ? findPath(from, slot.tile) : [],
      post: slot ? slot.tile : from,
      wanderAt: performance.now() + randomBetween(WANDER_MIN_MS, WANDER_MAX_MS),
      strolling: false,
      walkPhase: 0,
      idlePhase: Math.random() * Math.PI * 2,
      hopPhase: Math.random() * Math.PI * 2,
      sendT: 0,
      recallT: 0,
      recalling: false,
      awake,
      facing: 'south',
    });
  }

  /**
   * Put every Pokemon straight onto its post, skipping the walk.
   *
   * Browsers pause animation frames in a hidden tab, so coming back to the
   * dashboard would otherwise show the whole party trudging out from the
   * trainer again. Snapping means the lab is already correct the moment you
   * look at it.
   */
  snapToPosts(): void {
    for (const mon of this.mons.values()) {
      const destination = mon.path[mon.path.length - 1];
      if (destination) {
        [mon.x, mon.z] = tileToWorld(destination[0], destination[1]);
        mon.path.length = 0;
      }
      mon.sendT = 1;
      mon.strolling = false;
    }
  }

  private recall(activity: Activity): void {
    const mon = this.mons.get(activity);
    if (!mon) return;
    mon.recalling = true;
    mon.sleep.visible = false;
    this.retiring.push(mon);
    this.mons.delete(activity);
    releaseSlot(this.slotOwner(activity));
    live.positions.delete(this.monKey(activity));
  }

  /** One trainer holds several station slots, so keys include the work. */
  private slotOwner(activity: Activity): string {
    return `${this.agent.id}:${activity}`;
  }

  /** Interaction id for a single Pokemon, so you can talk to it directly. */
  private monKey(activity: Activity): string {
    return `mon:${this.agent.id}:${activity}`;
  }

  update(delta: number, camera: THREE.Camera, cameraYaw: number): void {
    this.trainer.faceCamera(camera, this.homeX, this.homeZ);

    // The trainer stands still, but still needs a camera-relative frame or
    // every trainer would face the same way from every angle.
    const [fx, fz] = FACING_VECTOR[this.facing];
    const stand = frameFor(facingFor(fx, fz, cameraYaw), null);
    this.trainer.setFrame(stand.frame, stand.flip, this.trainerSheet.frameCount);

    // The marker bobs so a trainer is findable at any zoom level.
    this.markerPhase += delta * 2.6;
    const bob = Math.sin(this.markerPhase) * 0.09;
    this.marker.position.y = TRAINER_HEIGHT + 0.75 + bob;
    this.marker.visible = !this.alert.visible;
    faceCameraY(this.marker, camera, this.homeX, this.homeZ);

    if (this.alert.visible) {
      this.alert.position.y = TRAINER_HEIGHT + 0.75 + bob;
      faceCameraY(this.alert, camera, this.homeX, this.homeZ);
    }

    for (const mon of this.mons.values()) {
      this.updateMon(mon, delta, camera, cameraYaw);
      live.positions.set(this.monKey(mon.activity), {
        x: mon.x,
        z: mon.z,
        label: monLabel(this.agent, mon.activity),
      });
    }

    for (let i = this.retiring.length - 1; i >= 0; i--) {
      const mon = this.retiring[i];
      this.updateMon(mon, delta, camera, cameraYaw);
      if (mon.recallT >= 1) {
        this.group.remove(mon.billboard.group, mon.sleep);
        disposeSprite(mon.sleep);
        mon.billboard.dispose();
        this.retiring.splice(i, 1);
      }
    }
  }

  /**
   * Keeps a Pokemon busy at its station.
   *
   * A working Pokemon potters about within a couple of tiles of its post rather
   * than standing on one spot, which reads as somebody doing a job instead of a
   * sprite that happens to be placed there. A sleeping one just walks back to
   * its post and stays put.
   */
  private decideNextMove(mon: Mon): void {
    const here = worldToTile(mon.x, mon.z);

    if (!mon.awake) {
      // Head home if it dozed off mid-wander, otherwise stay still.
      if (here[0] !== mon.post[0] || here[1] !== mon.post[1]) {
        mon.path = findPath(here, mon.post);
        mon.strolling = true;
      }
      return;
    }

    const now = performance.now();
    if (now < mon.wanderAt) return;
    mon.wanderAt = now + randomBetween(WANDER_MIN_MS, WANDER_MAX_MS);

    const target = this.pickWanderTile(mon, here);
    if (target) {
      mon.path = findPath(here, target);
      mon.strolling = true;
    }
  }

  /** A walkable tile near the post that is not the one we're standing on. */
  private pickWanderTile(mon: Mon, here: Tile): Tile | null {
    for (let attempt = 0; attempt < 8; attempt++) {
      const dx = Math.round(randomBetween(-WANDER_RADIUS, WANDER_RADIUS));
      const dy = Math.round(randomBetween(-WANDER_RADIUS, WANDER_RADIUS));
      const x = mon.post[0] + dx;
      const y = mon.post[1] + dy;

      if (x === here[0] && y === here[1]) continue;
      if (!isWalkable(x, y)) continue;
      return [x, y];
    }
    return null;
  }

  private updateMon(
    mon: Mon,
    delta: number,
    camera: THREE.Camera,
    cameraYaw: number,
  ): void {
    if (mon.recalling) {
      mon.recallT = Math.min(1, mon.recallT + delta / RECALL_TIME);
      // Shrink back toward the trainer, tinted red like a recall beam.
      const t = 1 - mon.recallT;
      mon.billboard.setScale(Math.max(0.001, t));
      mon.billboard.setTint(1, 0.45 * t + 0.2, 0.35 * t + 0.2);
      mon.x += (this.homeX - mon.x) * Math.min(1, delta * 9);
      mon.z += (this.homeZ - mon.z) * Math.min(1, delta * 9);
    } else if (mon.sendT < 1) {
      mon.sendT = Math.min(1, mon.sendT + delta / SEND_TIME);
      // Pop slightly past full size, then settle - a ball-burst feel.
      const overshoot = Math.sin(mon.sendT * Math.PI) * 0.18;
      mon.billboard.setScale(mon.sendT + overshoot);
      mon.billboard.setFlash(1 - mon.sendT);
    } else {
      mon.billboard.setScale(1);
      mon.billboard.setFlash(0);
      const shade = mon.awake ? 1 : ASLEEP_TINT;
      mon.billboard.setTint(shade, shade, mon.awake ? 1 : ASLEEP_TINT + 0.06);
    }

    if (!mon.recalling && mon.path.length === 0 && mon.sendT >= 1) {
      this.decideNextMove(mon);
    }

    if (!mon.recalling && mon.path.length > 0) {
      const step = (mon.strolling ? MON_STROLL_SPEED : MON_SPEED) * delta;
      const [tx, tz] = tileToWorld(mon.path[0][0], mon.path[0][1]);
      const dx = tx - mon.x;
      const dz = tz - mon.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= step) {
        mon.x = tx;
        mon.z = tz;
        mon.path.shift();
      } else {
        mon.x += (dx / dist) * step;
        mon.z += (dz / dist) * step;
      }
      // Match the bob to the pace, or an ambling Pokemon looks like it is
      // sprinting on the spot.
      // Step cadence follows distance travelled, not wall time, so the walk
      // reads correctly at both the marching and strolling speeds.
      mon.walkPhase += step * STEPS_PER_TILE;
      mon.facing = facingFor(dx / dist, dz / dist, cameraYaw);
      mon.billboard.setLift(0);
    } else if (!mon.recalling) {
      // Awake Pokemon bob briskly and hop every so often, as if busy with
      // something; sleeping ones just breathe.
      mon.idlePhase += delta * (mon.awake ? 2.4 : 0.9);
      let lift = Math.sin(mon.idlePhase) * (mon.awake ? 0.05 : 0.02);

      if (mon.awake) {
        mon.hopPhase += delta * 0.7;
        // A short hop at the top of each cycle, flat for the rest of it.
        const hop = Math.sin(mon.hopPhase % (Math.PI * 2));
        if (hop > 0.86) lift += (hop - 0.86) * 1.6;
      }

      mon.billboard.setShadow(1, mon.awake ? 0.5 : 0.4);
      mon.billboard.setLift(lift);
    }

    // Real walk frames do the work now, so nothing here fakes motion. Standing
    // Pokemon hold the first frame of whichever way they are facing.
    const walking = !mon.recalling && mon.path.length > 0;
    const { frame, flip } = walkerFrameFor(mon.facing, walking ? mon.walkPhase : null);
    mon.billboard.setFrame(frame, flip, WALKER_FRAME_COUNT);

    // The billboard lives under the trainer group, so place it in local space.
    const localX = mon.x - this.homeX;
    const localZ = mon.z - this.homeZ;
    mon.billboard.setPosition(localX, localZ);
    mon.billboard.faceCamera(camera, mon.x, mon.z);

    const dozing = !mon.awake && !mon.recalling && mon.path.length === 0 && mon.sendT >= 1;
    mon.sleep.visible = dozing;
    if (dozing) {
      mon.sleep.position.set(
        localX + 0.45,
        MON_HEIGHT + 0.35 + Math.sin(mon.idlePhase * 1.6) * 0.07,
        localZ,
      );
      faceCameraY(mon.sleep, camera, mon.x, mon.z);
    }
  }

  dispose(): void {
    releaseAllSlots(this.agent.id);
    releaseHome(this.agent.id);
    live.positions.delete(this.agent.id);

    this.trainer.dispose();
    for (const mon of [...this.mons.values(), ...this.retiring]) {
      live.positions.delete(this.monKey(mon.activity));
      mon.billboard.dispose();
      disposeSprite(mon.sleep);
    }
    this.mons.clear();
    this.retiring.length = 0;

    disposeSprite(this.marker);
    disposeSprite(this.alert);
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function monLabel(agent: AgentState, activity: Activity): string {
  const member = activeTeam(agent).find((m) => m.activity === activity);
  return member ? member.species.name : 'POKéMON';
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** World-space compass directions, as heading vectors. */
const FACING_VECTOR: Record<Facing, [number, number]> = {
  south: [0, 1],
  north: [0, -1],
  east: [1, 0],
  west: [-1, 0],
};


function makeOverheadSprite(texture: THREE.Texture, size: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.5,
      depthWrite: false,
    }),
  );
}

function disposeSprite(mesh: THREE.Mesh): void {
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
}

function faceCameraY(
  object: THREE.Object3D,
  camera: THREE.Camera,
  worldX: number,
  worldZ: number,
): void {
  object.rotation.y = Math.atan2(camera.position.x - worldX, camera.position.z - worldZ);
}
