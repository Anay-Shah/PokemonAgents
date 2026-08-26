import * as THREE from 'three';
import { activeTeam, type AgentState, type Activity } from '@agentshell/shared';
import {
  allowsFlight,
  clearanceOffset,
  isWalkable,
  tileToWorld,
  worldToTile,
} from './labMap.js';
import { findPath, type Tile } from './pathfinding.js';
import {
  claimHome,
  claimSlot,
  landmarkFor,
  releaseAllSlots,
  releaseHome,
  releaseSlot,
  type Landmark,
} from './stations.js';
import { pokemonWalkerTexture } from './pokemonTextures.js';
import {
  Billboard,
  getAlertTexture,
  getConfusionTexture,
  getMarkerTexture,
  getSleepTexture,
  getSpeechTexture,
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
/**
 * How long a Pokemon looks confused after its work errors.
 *
 * Short on purpose: this marks the moment a tool call failed, not a state the
 * session is stuck in. Long enough to catch out of the corner of your eye,
 * short enough that a lab full of "?" bubbles means something is really wrong.
 */
const CONFUSION_MS = 5_000;
/** How long a speech bubble stays visible over a Pokemon. */
const SPEECH_MS = 6_000;

/** Sprite frames per tile travelled. Sets the walk cadence for every speed. */
const STEPS_PER_TILE = 4;

/**
 * Flight, for the Pokemon that have no business walking anywhere.
 *
 * There is no flying sprite sheet - the HGSS overworld sheets are all walk
 * cycles - so a flying type flies by being lifted off the ground, circling its
 * landmark instead of standing at a wall, and playing its walk cycle fast
 * enough to read as wingbeats. The shadow stays on the ground and shrinks,
 * which is what actually sells the height.
 */
const FLIGHT_SPEED = 3.0;
/** Wing frames per second while airborne, independent of ground pace. */
const FLAP_RATE = 7;
/** How fast it climbs and descends, as a fraction of the gap per second. */
const CLIMB_EASE = 1.6;
/** Height above which the sprite is treated as clear of everything below it. */
const AIRBORNE_ABOVE = 0.6;

/** How far from its post a working Pokemon will wander, in tiles. */
const WANDER_RADIUS = 2;
/** Gap between one wander and the next, in milliseconds. */
const WANDER_MIN_MS = 900;
const WANDER_MAX_MS = 3200;

interface Mon {
  activity: Activity;
  billboard: Billboard;
  sleep: THREE.Mesh;
  /** The "?" bubble shown when this station's last tool call errored. */
  confusion: THREE.Mesh;
  /** Speech bubble shown when this Pokemon receives an inter-agent message. */
  speech: THREE.Mesh;
  /** `Date.now()` when the speech bubble should hide. 0 = hidden. */
  speechUntil: number;
  x: number;
  z: number;
  /**
   * Where the sprite is actually drawn: `x`/`z` nudged clear of any furniture
   * it is standing against. The tile it occupies never moves.
   */
  drawX: number;
  drawZ: number;
  /** True while its station's work is in an errored state. */
  confused: boolean;
  path: Tile[];
  /** The station tile this Pokemon is assigned to and returns to when idle. */
  post: Tile;
  /** Timestamp of the next wander while working. */
  wanderAt: number;
  /** True while ambling around the station rather than travelling to it. */
  strolling: boolean;
  /** Flying types circle their landmark instead of standing at it. */
  flying: boolean;
  /** What to circle, in world space, or null if there is nothing to circle. */
  circle: { x: number; z: number; radius: number; altitude: number } | null;
  /** Where it is around that circle, in radians. */
  flightPhase: number;
  /** Current height off the ground, eased toward the cruise or toward zero. */
  altitude: number;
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
    const home = claimHome(agent.id, agent.isPrimary);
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

    const confusion = makeOverheadSprite(getConfusionTexture(), 0.6);
    confusion.position.y = MON_HEIGHT + 0.4;
    confusion.visible = false;
    this.group.add(confusion);

    const speech = makeOverheadSprite(getSpeechTexture(), 0.6);
    speech.position.y = MON_HEIGHT + 0.5;
    speech.visible = false;
    this.group.add(speech);

    const from = worldToTile(this.homeX, this.homeZ);
    const slot = claimSlot(this.slotOwner(activity), activity, from, species.types);

    // Where it stands is the map's business; whether it stands at all is the
    // species'. A flying type is given the same post - so it is still posted to
    // the right landmark, and still answers when you walk up to it - but it
    // circles the place rather than queueing at its wall.
    const flying = allowsFlight() && species.types.includes('flying');
    const landmark = flying ? landmarkFor(activity, species.types) : null;

    this.mons.set(activity, {
      activity,
      billboard,
      sleep,
      confusion,
      speech,
      speechUntil: 0,
      x: this.homeX,
      z: this.homeZ,
      drawX: this.homeX,
      drawZ: this.homeZ,
      confused: false,
      path: slot ? findPath(from, slot.tile) : [],
      post: slot ? slot.tile : from,
      wanderAt: performance.now() + randomBetween(WANDER_MIN_MS, WANDER_MAX_MS),
      strolling: false,
      flying,
      circle: landmark ? circleFor(landmark) : null,
      flightPhase: Math.random() * Math.PI * 2,
      altitude: 0,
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

  /**
   * Show a speech bubble over the Pokemon handling the given activity.
   * Called when an inter-agent dialogue message targets this trainer's role.
   */
  showSpeech(activity: Activity): void {
    const mon = this.mons.get(activity);
    if (!mon) return;
    mon.speechUntil = Date.now() + SPEECH_MS;
  }

  private recall(activity: Activity): void {
    const mon = this.mons.get(activity);
    if (!mon) return;
    mon.recalling = true;
    mon.sleep.visible = false;
    mon.confusion.visible = false;
    mon.confused = false;
    this.retiring.push(mon);
    this.mons.delete(activity);
    releaseSlot(this.slotOwner(activity));
    live.positions.delete(this.monKey(activity));
  }

  /**
   * The station whose last tool call failed, while that is still recent.
   *
   * Read every frame rather than latched in `applyState`, because the bubble
   * has to expire on its own without another update from the server arriving.
   */
  private confusedActivity(): Activity | null {
    const { lastErrorAt, lastErrorActivity } = this.agent;
    if (!lastErrorAt || !lastErrorActivity) return null;
    if (Date.now() - lastErrorAt > CONFUSION_MS) return null;
    return lastErrorActivity;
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

    const confusedActivity = this.confusedActivity();

    for (const mon of this.mons.values()) {
      mon.confused = mon.activity === confusedActivity;
      this.updateMon(mon, delta, camera, cameraYaw);
      // The drawn position, not the logical one, so walking up to a Pokemon
      // standing off a bookcase matches where you can see it.
      live.positions.set(this.monKey(mon.activity), {
        x: mon.drawX,
        z: mon.drawZ,
        label: monLabel(this.agent, mon.activity),
      });
    }

    for (let i = this.retiring.length - 1; i >= 0; i--) {
      const mon = this.retiring[i];
      this.updateMon(mon, delta, camera, cameraYaw);
      if (mon.recallT >= 1) {
        this.group.remove(mon.billboard.group, mon.sleep, mon.confusion, mon.speech);
        disposeSprite(mon.sleep);
        disposeSprite(mon.confusion);
        disposeSprite(mon.speech);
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

    // A flying type is settled the moment it is out of the ball: it never walks
    // anywhere, so it never asks for a next move.
    const flying = mon.flying && !mon.recalling && mon.sendT >= 1;

    if (!flying && !mon.recalling && mon.path.length === 0 && mon.sendT >= 1) {
      this.decideNextMove(mon);
    }

    if (flying) {
      this.updateFlight(mon, delta, cameraYaw);
    } else if (!mon.recalling && mon.path.length > 0) {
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
    // Pokemon hold the first frame of whichever way they are facing; an
    // airborne one runs the same cycle continuously, as wingbeats.
    const moving = (!mon.recalling && mon.path.length > 0) || (flying && mon.awake);
    const { frame, flip } = walkerFrameFor(mon.facing, moving ? mon.walkPhase : null);
    mon.billboard.setFrame(frame, flip, WALKER_FRAME_COUNT);

    // Held clear of anything solid it is standing against, so the sprite never
    // reads as being inside the furniture it is working at. Skipped once it is
    // properly off the ground: up there it is over the furniture, not beside it.
    const [offsetX, offsetZ] =
      mon.altitude > AIRBORNE_ABOVE ? [0, 0] : clearanceOffset(mon.x, mon.z);
    mon.drawX = mon.x + offsetX;
    mon.drawZ = mon.z + offsetZ;

    // The billboard lives under the trainer group, so place it in local space.
    const localX = mon.drawX - this.homeX;
    const localZ = mon.drawZ - this.homeZ;
    mon.billboard.setPosition(localX, localZ);
    mon.billboard.faceCamera(camera, mon.drawX, mon.drawZ);

    const settled = !mon.recalling && mon.sendT >= 1;
    const confused = mon.confused && settled;
    mon.confusion.visible = confused;
    if (confused) {
      mon.confusion.position.set(
        localX + 0.45,
        MON_HEIGHT + 0.4 + Math.sin(mon.idlePhase * 2.2) * 0.09,
        localZ,
      );
      faceCameraY(mon.confusion, camera, mon.drawX, mon.drawZ);
    }

    // Speech bubble from inter-agent orchestrator messages.
    const speaking = mon.speechUntil > 0 && Date.now() < mon.speechUntil && settled;
    mon.speech.visible = speaking;
    if (speaking) {
      mon.speech.position.set(
        localX + 0.45,
        MON_HEIGHT + 0.5 + Math.sin(mon.idlePhase * 2.0) * 0.07,
        localZ,
      );
      faceCameraY(mon.speech, camera, mon.drawX, mon.drawZ);
    }

    // One bubble at a time: a confused Pokemon is awake enough to look puzzled.
    // Speech takes priority over sleep but not over confusion.
    const dozing =
      !mon.awake && !confused && !speaking && settled && mon.path.length === 0;
    mon.sleep.visible = dozing;
    if (dozing) {
      mon.sleep.position.set(
        localX + 0.45,
        MON_HEIGHT + 0.35 + Math.sin(mon.idlePhase * 1.6) * 0.07,
        localZ,
      );
      faceCameraY(mon.sleep, camera, mon.drawX, mon.drawZ);
    }
  }

  /**
   * Circles a flying type around its landmark, or brings it in to land.
   *
   * Awake, it flies a lap of whatever it was posted to - the Burned Tower for
   * Charizard, the Bell Tower for anything else on the wing - at a height and
   * radius the landmark itself decides, so it clears the building it is
   * circling without either being hard-coded. Asleep, it glides back to its
   * post and settles, because a dozing Pokemon should be somewhere you can walk
   * up to it.
   *
   * No pathfinding at any point: it is flying, and walls are not its problem.
   */
  private updateFlight(mon: Mon, delta: number, cameraYaw: number): void {
    mon.path.length = 0;

    const [postX, postZ] = tileToWorld(mon.post[0], mon.post[1]);
    let targetX = postX;
    let targetZ = postZ;
    let wantAltitude = 0;

    if (mon.awake && mon.circle) {
      // Angular speed from the radius, so a lap of the Bell Tower is flown at
      // the same pace as a lap of anything smaller.
      mon.flightPhase += (FLIGHT_SPEED / mon.circle.radius) * delta;
      targetX = mon.circle.x + Math.cos(mon.flightPhase) * mon.circle.radius;
      targetZ = mon.circle.z + Math.sin(mon.flightPhase) * mon.circle.radius;
      wantAltitude = mon.circle.altitude;
    } else if (mon.awake) {
      // Nothing to circle: hover over the post instead of standing on it.
      wantAltitude = MON_HEIGHT * 0.8;
    }

    const dx = targetX - mon.x;
    const dz = targetZ - mon.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.001) {
      const move = Math.min(FLIGHT_SPEED * delta, dist);
      mon.x += (dx / dist) * move;
      mon.z += (dz / dist) * move;
      if (dist > 0.08) mon.facing = facingFor(dx / dist, dz / dist, cameraYaw);
    }

    mon.altitude += (wantAltitude - mon.altitude) * Math.min(1, delta * CLIMB_EASE);
    mon.idlePhase += delta * 2;
    if (mon.awake) mon.walkPhase += delta * FLAP_RATE;

    const airborne = mon.altitude > AIRBORNE_ABOVE;
    mon.billboard.setLift(mon.altitude + Math.sin(mon.idlePhase) * (airborne ? 0.14 : 0.04));
    // After setLift, not before: setting the lift recomputes the transform and
    // takes the shadow's scale with it.
    mon.billboard.setShadow(
      Math.max(0.35, 1 - mon.altitude * 0.07),
      Math.max(0.12, 0.5 - mon.altitude * 0.045),
    );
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
      disposeSprite(mon.confusion);
      disposeSprite(mon.speech);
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

/** A landmark's tile-space circle, in the world space the actors move in. */
function circleFor(landmark: Landmark): {
  x: number;
  z: number;
  radius: number;
  altitude: number;
} {
  const [x, z] = tileToWorld(landmark.cx, landmark.cy);
  return { x, z, radius: landmark.radius, altitude: landmark.altitude };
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
