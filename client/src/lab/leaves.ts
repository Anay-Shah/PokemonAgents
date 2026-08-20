import * as THREE from 'three';

/**
 * Weather, for maps that are outdoors.
 *
 * Ecruteak is a late-autumn town, so what falls on it is leaves. They arrive in
 * **gusts** rather than as a steady drizzle: a constant fall reads as static
 * on the screen and, worse, as something being wrong with the renderer. A town
 * that is still for twenty seconds and then has a wind go through it reads as
 * weather. Each gust picks its own direction, so successive waves cross.
 *
 * This is scenery and nothing else. It never touches collision, stations or
 * agent state, and a map that leaves `falling` unset simply has none of it -
 * which is how Oak's lab, being a room with a ceiling, stays dry.
 */

export interface FallingLeavesOptions {
  /** Leaves released by a single gust. */
  waveSize: number;
  /** Seconds between gusts, before jitter. */
  waveEvery: number;
  /** How much of `waveEvery` to vary the wait by, 0-1, so gusts aren't metronomic. */
  waveJitter: number;
  /** How high above the ground a leaf enters. */
  ceiling: number;
  /** The colours leaves are drawn in; one is picked per leaf. */
  colors: string[];
}

/** Hard ceiling on live leaves, so a slow machine cannot be gusted to death. */
const MAX_LEAVES = 320;
/** World units across, for one leaf. */
const LEAF_SIZE = 0.34;

const FALL_MIN = 0.55;
const FALL_MAX = 1.15;
const WIND_MIN = 0.35;
const WIND_MAX = 1.4;
/** Sideways sway, in world units and radians per second. */
const SWAY_AMPLITUDE = 0.55;
const SWAY_RATE_MIN = 0.9;
const SWAY_RATE_MAX = 2.2;
const SPIN_RATE = 2.6;

/**
 * A leaf, as eight pixels of one colour plus a darker vein.
 *
 * Drawn here rather than through `makeTileTexture` because that builds opaque
 * 16x16 ground tiles - a leaf needs an alpha channel and is far smaller than a
 * tile. Space is transparent.
 */
const LEAF_ART = [
  '  XX    ',
  ' XXXX   ',
  'XXXXXXv ',
  'XXXXXvX ',
  'XXXXvXX ',
  ' XXvXX  ',
  '  vXX   ',
  ' v      ',
];

function leafTexture(color: string): THREE.CanvasTexture {
  const size = LEAF_ART.length;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const vein = shade(color, 0.62);
  for (let y = 0; y < size; y++) {
    const row = LEAF_ART[y];
    for (let x = 0; x < size; x++) {
      const ch = row[x] ?? ' ';
      if (ch === ' ') continue;
      ctx.fillStyle = ch === 'v' ? vein : color;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Multiply a #rrggbb colour toward black. */
function shade(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const part = (shift: number) =>
    Math.round(((n >> shift) & 0xff) * factor)
      .toString(16)
      .padStart(2, '0');
  return `#${part(16)}${part(8)}${part(0)}`;
}

interface Leaf {
  alive: boolean;
  /** Which of the meshes - one per colour - this leaf belongs to. */
  bucket: number;
  x: number;
  y: number;
  z: number;
  fall: number;
  windX: number;
  windZ: number;
  swayPhase: number;
  swayRate: number;
  spin: number;
  spinRate: number;
  scale: number;
}

export class FallingLeaves {
  readonly group = new THREE.Group();

  /** One instanced mesh per colour: an InstancedMesh has a single material. */
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly textures: THREE.CanvasTexture[] = [];
  private readonly geometry = new THREE.PlaneGeometry(LEAF_SIZE, LEAF_SIZE);

  private readonly leaves: Leaf[] = [];
  private nextWaveIn: number;

  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly spinQuat = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly axis = new THREE.Vector3(0, 0, 1);

  constructor(
    private readonly options: FallingLeavesOptions,
    private readonly width: number,
    private readonly depth: number,
  ) {
    for (const color of options.colors) {
      const texture = leafTexture(color);
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        // Cut-out rather than blended: blended pixel art loses its edges, and
        // sorting hundreds of leaves against each other is not worth the cost.
        alphaTest: 0.5,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.InstancedMesh(this.geometry, material, MAX_LEAVES);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.count = MAX_LEAVES;
      this.textures.push(texture);
      this.meshes.push(mesh);
      this.group.add(mesh);
    }

    for (let i = 0; i < MAX_LEAVES; i++) {
      this.leaves.push({
        alive: false,
        bucket: 0,
        x: 0,
        y: 0,
        z: 0,
        fall: 0,
        windX: 0,
        windZ: 0,
        swayPhase: 0,
        swayRate: 0,
        spin: 0,
        spinRate: 0,
        scale: 1,
      });
    }

    // Start part-way through the first wait, so a map switch does not always
    // begin with the same beat of silence.
    this.nextWaveIn = options.waveEvery * Math.random();
    this.hideAll();
  }

  update(delta: number, camera: THREE.Camera): void {
    this.nextWaveIn -= delta;
    if (this.nextWaveIn <= 0) {
      this.gust();
      const { waveEvery, waveJitter } = this.options;
      this.nextWaveIn = waveEvery * (1 + (Math.random() * 2 - 1) * waveJitter);
    }

    for (const leaf of this.leaves) {
      if (!leaf.alive) continue;

      leaf.y -= leaf.fall * delta;
      leaf.swayPhase += leaf.swayRate * delta;
      leaf.spin += leaf.spinRate * delta;

      const sway = Math.cos(leaf.swayPhase) * SWAY_AMPLITUDE * delta;
      // The sway is perpendicular to the wind, so a leaf scribbles across the
      // gust rather than oscillating along it.
      leaf.x += leaf.windX * delta - leaf.windZ * sway;
      leaf.z += leaf.windZ * delta + leaf.windX * sway;

      if (leaf.y <= 0.05) leaf.alive = false;
    }

    this.write(camera);
  }

  /** Release one wave: a shared wind, staggered heights so it arrives as a front. */
  private gust(): void {
    const angle = Math.random() * Math.PI * 2;
    const strength = WIND_MIN + Math.random() * (WIND_MAX - WIND_MIN);
    const windX = Math.sin(angle) * strength;
    const windZ = Math.cos(angle) * strength;

    const { waveSize, ceiling, colors } = this.options;
    let released = 0;

    for (const leaf of this.leaves) {
      if (released >= waveSize) break;
      if (leaf.alive) continue;

      leaf.alive = true;
      leaf.bucket = Math.floor(Math.random() * colors.length);
      leaf.x = (Math.random() - 0.5) * this.width;
      leaf.z = (Math.random() - 0.5) * this.depth;
      // Spread through a tall band rather than a plane: they then reach the
      // ground over several seconds instead of landing all at once.
      leaf.y = ceiling * (0.35 + Math.random() * 0.9);
      leaf.fall = FALL_MIN + Math.random() * (FALL_MAX - FALL_MIN);
      // Each leaf takes most of the gust, not all of it.
      const share = 0.6 + Math.random() * 0.6;
      leaf.windX = windX * share;
      leaf.windZ = windZ * share;
      leaf.swayPhase = Math.random() * Math.PI * 2;
      leaf.swayRate = SWAY_RATE_MIN + Math.random() * (SWAY_RATE_MAX - SWAY_RATE_MIN);
      leaf.spin = Math.random() * Math.PI * 2;
      leaf.spinRate = (Math.random() * 2 - 1) * SPIN_RATE;
      leaf.scale = 0.75 + Math.random() * 0.6;
      released++;
    }
  }

  /**
   * Push the leaves into the instance matrices.
   *
   * Each mesh gets every slot written every frame - dead leaves and leaves
   * belonging to another colour are written at zero scale rather than skipped,
   * because an InstancedMesh has no per-instance visibility and leaving a stale
   * matrix behind would strand a leaf in mid-air.
   */
  private write(camera: THREE.Camera): void {
    for (let bucket = 0; bucket < this.meshes.length; bucket++) {
      const mesh = this.meshes[bucket];

      for (let i = 0; i < MAX_LEAVES; i++) {
        const leaf = this.leaves[i];
        if (!leaf.alive || leaf.bucket !== bucket) {
          this.scale.setScalar(0);
          this.position.set(0, -1000, 0);
          this.quaternion.identity();
        } else {
          this.position.set(leaf.x, leaf.y, leaf.z);
          // Face the camera, then spin in the plane of the screen: a leaf that
          // tumbled in world space would edge-on vanish half the time.
          this.spinQuat.setFromAxisAngle(this.axis, leaf.spin);
          this.quaternion.copy(camera.quaternion).multiply(this.spinQuat);
          this.scale.setScalar(leaf.scale);
        }
        this.matrix.compose(this.position, this.quaternion, this.scale);
        mesh.setMatrixAt(i, this.matrix);
      }

      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private hideAll(): void {
    this.scale.setScalar(0);
    this.position.set(0, -1000, 0);
    this.quaternion.identity();
    this.matrix.compose(this.position, this.quaternion, this.scale);
    for (const mesh of this.meshes) {
      for (let i = 0; i < MAX_LEAVES; i++) mesh.setMatrixAt(i, this.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    for (const texture of this.textures) texture.dispose();
    this.geometry.dispose();
    this.group.clear();
  }
}
