import * as THREE from 'three';

/**
 * Pixel-art billboards: the HD-2D half of the look. A sprite is a quad that
 * always faces the camera, rotating on Y only so it stays upright as the camera
 * orbits, drawn unlit for crispness and grounded with a soft blob shadow.
 *
 * A real cast shadow from a camera-facing plane would swing around as the
 * camera moves, so the blob is both cheaper and more correct here.
 */

const VERT = /* glsl */ `
  uniform float uBow;
  uniform float uPush;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);

    // In view space +Z points at the camera, so this lifts the sprite off
    // whatever it is standing against.
    //
    // A billboard is far wider than the tile it stands on - a Pokemon quad is
    // 2.5 units across on a 1 unit tile - and it also leans back to meet the
    // camera's elevation. Both push parts of the quad into the furniture
    // beside and behind it, which is what made a Pokemon look half-buried in a
    // bookcase. No amount of moving the sprite along the floor can fix that:
    // the geometry genuinely intersects.
    //
    // uPush repays the backward lean for the sprite as a whole; uBow curves the
    // left and right edges forward so they clear the neighbouring tiles while
    // the centre stays planted where the character actually is.
    mv.z += uPush + uBow * abs(uv.x - 0.5) * 2.0;

    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform float uFlash;
  uniform float uOpacity;
  uniform vec3 uTint;
  // Sub-rectangle of the texture to draw, for sprite-sheet frames. Defaults to
  // the whole image, so single-image sprites need no special handling.
  uniform float uFrameOffset;
  uniform float uFrameScale;
  uniform float uFlip;
  varying vec2 vUv;

  void main() {
    float u = mix(vUv.x, 1.0 - vUv.x, uFlip);
    vec2 uv = vec2(uFrameOffset + u * uFrameScale, vUv.y);

    vec4 texel = texture2D(uMap, uv);
    if (texel.a < 0.5) discard;
    vec3 rgb = mix(texel.rgb * uTint, vec3(1.0), uFlash);
    gl_FragColor = vec4(rgb, uOpacity);
  }
`;

/**
 * How much of the camera's elevation a sprite leans back to meet.
 *
 * 1 would face the camera exactly and never distort, but sprites then read as
 * floating cards rather than things standing in the room. Just under 1 keeps a
 * trace of perspective while removing nearly all the squashing.
 */
const TILT_TOWARD_CAMERA = 0.88;

/**
 * How much of the sprite's backward lean is paid back by pushing it toward the
 * camera, and how far its edges bow forward, as a fraction of its half-width.
 *
 * Both exist to stop the quad intersecting the furniture the character is
 * standing at. Larger values clear more furniture but start letting a sprite
 * show through something genuinely in front of it, so they are tuned to just
 * over what the tallest station furniture needs.
 */
const PUSH_FRACTION = 0.55;
const BOW_FRACTION = 1.0;

let blobTexture: THREE.CanvasTexture | null = null;

function getBlobTexture(): THREE.CanvasTexture {
  if (blobTexture) return blobTexture;

  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, 'rgba(20,28,38,0.8)');
  gradient.addColorStop(0.6, 'rgba(20,28,38,0.3)');
  gradient.addColorStop(1, 'rgba(20,28,38,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  blobTexture = new THREE.CanvasTexture(canvas);
  blobTexture.colorSpace = THREE.SRGBColorSpace;
  return blobTexture;
}

/**
 * A billboard plus its ground shadow, as one group whose origin sits on the
 * floor at the character's feet.
 */
export class Billboard {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;

  private readonly plane: THREE.Mesh;
  private readonly shadow: THREE.Mesh;
  private readonly yawNode = new THREE.Group();
  private readonly pitchNode = new THREE.Group();
  private readonly baseY: number;
  private readonly baseShadowOpacity = 0.5;

  // Transform is composed from these rather than written straight onto the
  // mesh, so scale, squash and lift can be set independently each frame.
  private scale = 1;
  private squashX = 1;
  private squashY = 1;
  private lift = 0;

  constructor(texture: THREE.Texture, height: number, aspect: number) {
    const width = height * aspect;

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: true,
      uniforms: {
        uMap: { value: texture },
        uFlash: { value: 0 },
        uOpacity: { value: 1 },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uFrameOffset: { value: 0 },
        uFrameScale: { value: 1 },
        uFlip: { value: 0 },
        uBow: { value: width * 0.5 * BOW_FRACTION },
        uPush: { value: 0 },
      },
    });

    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), this.material);
    this.baseY = height / 2;
    this.plane.position.y = this.baseY;

    // Yaw and pitch live on separate nested nodes rather than one Euler, so
    // the order they compose in is unambiguous. The pitch node sits at the
    // sprite's feet, so tilting it leans the sprite back without lifting it
    // off the floor.
    this.pitchNode.add(this.plane);
    this.yawNode.add(this.pitchNode);

    const radius = width * 0.5;
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2.2, radius * 2.2),
      new THREE.MeshBasicMaterial({
        map: getBlobTexture(),
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.03;

    this.group.add(this.shadow, this.yawNode);
  }

  setTexture(texture: THREE.Texture): void {
    this.material.uniforms.uMap.value = texture;
  }

  setPosition(x: number, z: number): void {
    this.group.position.x = x;
    this.group.position.z = z;
  }

  /** Vertical offset for the walking bob or an idle float. */
  setLift(lift: number): void {
    this.lift = lift;
    this.applyScale();
  }

  /**
   * Uniform scale, used for the send-out and recall animations. The sprite
   * keeps its feet on the floor as it grows and shrinks.
   */
  setScale(scale: number): void {
    this.scale = scale;
    this.applyScale();
  }

  /**
   * Non-uniform scale on top of `setScale`, for squash and stretch: a walking
   * character widens and shortens as it lands, then narrows and stretches at
   * the top of the step.
   */
  setSquash(squashX: number, squashY: number): void {
    this.squashX = squashX;
    this.squashY = squashY;
    this.applyScale();
  }

  /** A few degrees of tilt in the direction of travel. */
  setLean(radians: number): void {
    this.plane.rotation.z = radians;
  }

  /**
   * Draw one frame of a horizontal sprite strip, optionally mirrored.
   * Called every frame while walking, so it only touches uniform values.
   */
  setFrame(index: number, flip: boolean, frameCount: number): void {
    const count = Math.max(1, frameCount);
    const clamped = Math.min(Math.max(0, index), count - 1);
    this.material.uniforms.uFrameScale.value = 1 / count;
    this.material.uniforms.uFrameOffset.value = clamped / count;
    this.material.uniforms.uFlip.value = flip ? 1 : 0;
  }

  /** Grow and darken the ground shadow as a foot lands. */
  setShadow(scale: number, opacity: number): void {
    this.shadow.scale.setScalar(Math.max(0.001, scale));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = opacity;
  }

  private applyScale(): void {
    this.plane.scale.set(this.scale * this.squashX, this.scale * this.squashY, 1);
    this.plane.position.y = this.baseY * this.scale * this.squashY + this.lift;
    this.shadow.scale.setScalar(Math.max(0.001, this.scale));
  }

  setFlash(v: number): void {
    this.material.uniforms.uFlash.value = v;
  }

  setOpacity(v: number): void {
    this.material.uniforms.uOpacity.value = v;
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = v * this.baseShadowOpacity;
  }

  setTint(r: number, g: number, b: number): void {
    this.material.uniforms.uTint.value.setRGB(r, g, b);
  }

  /**
   * Turn to face the camera. Takes the sprite's world position explicitly,
   * since the billboard is usually nested inside a group carrying the
   * placement.
   *
   * As well as yaw, the sprite leans back to meet the camera's elevation. The
   * camera looks down at roughly 45 degrees, and an strictly upright plane
   * viewed from there is foreshortened to about two-thirds its height - enough
   * to make a 16x32 character look squat and wrong. Leaning it back most of the
   * way recovers the proportions while keeping it planted on the floor.
   */
  faceCamera(camera: THREE.Camera, worldX: number, worldZ: number): void {
    const dx = camera.position.x - worldX;
    const dz = camera.position.z - worldZ;
    this.yawNode.rotation.y = Math.atan2(dx, dz);

    const horizontal = Math.hypot(dx, dz);
    const elevation = Math.atan2(camera.position.y - this.baseY, horizontal);
    // Negative tips the sprite's top away from the camera, which is what turns
    // its face toward a viewer positioned above it.
    const pitch = elevation * TILT_TOWARD_CAMERA;
    this.pitchNode.rotation.x = -pitch;

    // That lean puts the sprite's head this far behind its feet, straight into
    // anything standing behind it. Push the quad back toward the camera by a
    // fraction of it so the intersection is shared out rather than all at the
    // top, and scale with the current tilt so a top-down view - where there is
    // no lean at all - gets no push either.
    this.material.uniforms.uPush.value =
      this.baseY * 2 * Math.sin(pitch) * PUSH_FRACTION * this.scale;
  }

  dispose(): void {
    this.plane.geometry.dispose();
    this.material.dispose();
    this.shadow.geometry.dispose();
    (this.shadow.material as THREE.Material).dispose();
  }
}

/* ------------------------------------------------------------------ */
/* The "!" bubble shown over an agent waiting on a permission prompt    */
/* ------------------------------------------------------------------ */

// prettier-ignore
const ALERT: string[] = [
  '................',
  '..KKKKKKKKKKKK..',
  '.KWWWWWWWWWWWWK.',
  '.KWWWWWRRWWWWWK.',
  '.KWWWWWRRWWWWWK.',
  '.KWWWWWRRWWWWWK.',
  '.KWWWWWRRWWWWWK.',
  '.KWWWWWRRWWWWWK.',
  '.KWWWWWWWWWWWWK.',
  '.KWWWWWRRWWWWWK.',
  '.KWWWWWRRWWWWWK.',
  '.KWWWWWWWWWWWWK.',
  '..KKKKKKKKKKKK..',
  '.....KKWWKK.....',
  '.......KK.......',
  '................',
];

const ALERT_COLORS: Record<string, string | null> = {
  '.': null,
  K: '#2a2a35',
  W: '#f8f8f8',
  R: '#e2584a',
};

/** A downward chevron that floats over each trainer so they are findable. */
// prettier-ignore
const MARKER: string[] = [
  '................',
  '..KKKKKKKKKKKK..',
  '.KYYYYYYYYYYYYK.',
  '.KYWWWWWWWWWWYK.',
  '.KYWYYYYYYYYWYK.',
  '.KYWYYYYYYYYWYK.',
  '.KYWWWWWWWWWWYK.',
  '.KYYYYYYYYYYYYK.',
  '..KKYYYYYYYYKK..',
  '....KYYYYYYK....',
  '.....KYYYYK.....',
  '......KYYK......',
  '.......KK.......',
  '................',
  '................',
  '................',
];

const MARKER_COLORS: Record<string, string | null> = {
  '.': null,
  K: '#2a2a35',
  Y: '#f8d24a',
  W: '#f8f8f8',
};

let markerTexture: THREE.CanvasTexture | null = null;

export function getMarkerTexture(): THREE.CanvasTexture {
  if (markerTexture) return markerTexture;
  markerTexture = gridTexture(MARKER, MARKER_COLORS);
  return markerTexture;
}

/** Drifting "Zzz" shown over a Pokemon dozing at its station. */
// prettier-ignore
const SLEEP: string[] = [
  '..........KKKK..',
  '..........KZZK..',
  '.........KKZKK..',
  '........KKZKK...',
  '.......KZZZZK...',
  '.......KKKKK....',
  '................',
  '...KKKKK........',
  '...KZZZK........',
  '..KKZZKK........',
  '..KZZKK.........',
  '..KZZZZK........',
  '..KKKKKK........',
  '................',
  '................',
  '................',
];

const SLEEP_COLORS: Record<string, string | null> = {
  '.': null,
  K: '#2a2a35',
  Z: '#eaf2ff',
};

let sleepTexture: THREE.CanvasTexture | null = null;

export function getSleepTexture(): THREE.CanvasTexture {
  if (sleepTexture) return sleepTexture;
  sleepTexture = gridTexture(SLEEP, SLEEP_COLORS);
  return sleepTexture;
}

/**
 * The "?" bubble shown over a Pokemon whose last tool call came back an error.
 *
 * Deliberately a different shape and colour from the red "!" alert: that one
 * means the trainer needs you, this one means the work itself went wrong.
 */
// prettier-ignore
const CONFUSION: string[] = [
  '................',
  '..KKKKKKKKKKKK..',
  '.KWWWWWWWWWWWWK.',
  '.KWWWWPPPPWWWWK.',
  '.KWWWPPWWPPWWWK.',
  '.KWWWPPWWPPWWWK.',
  '.KWWWWWWWPPWWWK.',
  '.KWWWWWWPPWWWWK.',
  '.KWWWWWPPWWWWWK.',
  '.KWWWWWPPWWWWWK.',
  '.KWWWWWWWWWWWWK.',
  '.KWWWWWPPWWWWWK.',
  '.KWWWWWPPWWWWWK.',
  '..KKKKKKKKKKKK..',
  '.....KKWWKK.....',
  '.......KK.......',
];

const CONFUSION_COLORS: Record<string, string | null> = {
  '.': null,
  K: '#2a2a35',
  W: '#f8f8f8',
  P: '#8a5fd8',
};

let confusionTexture: THREE.CanvasTexture | null = null;

export function getConfusionTexture(): THREE.CanvasTexture {
  if (confusionTexture) return confusionTexture;
  confusionTexture = gridTexture(CONFUSION, CONFUSION_COLORS);
  return confusionTexture;
}

let alertTexture: THREE.CanvasTexture | null = null;

export function getAlertTexture(): THREE.CanvasTexture {
  if (alertTexture) return alertTexture;
  alertTexture = gridTexture(ALERT, ALERT_COLORS);
  return alertTexture;
}

/**
 * Speech bubble shown over a Pokemon when it receives an inter-agent message
 * from the orchestrator. A rounded chat bubble with "..." to indicate dialogue.
 */
// prettier-ignore
const SPEECH: string[] = [
  '................',
  '.KKKKKKKKKKKKKK.',
  'KWWWWWWWWWWWWWWK',
  'KWWWWWWWWWWWWWWK',
  'KWWBBWWBBWWBBWWK',
  'KWWBBWWBBWWBBWWK',
  'KWWWWWWWWWWWWWWK',
  'KWWWWWWWWWWWWWWK',
  '.KKKKKKKKKKKKKK.',
  '..KWK...........',
  '.KWK............',
  'KK..............',
  '................',
  '................',
  '................',
  '................',
];

const SPEECH_COLORS: Record<string, string | null> = {
  '.': null,
  K: '#2a2a35',
  W: '#f8f8f8',
  B: '#4a90d9',
};

let speechTexture: THREE.CanvasTexture | null = null;

export function getSpeechTexture(): THREE.CanvasTexture {
  if (speechTexture) return speechTexture;
  speechTexture = gridTexture(SPEECH, SPEECH_COLORS);
  return speechTexture;
}

/** Turn a 16x16 character grid into a nearest-filtered transparent texture. */
function gridTexture(
  grid: string[],
  colors: Record<string, string | null>,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const color = colors[grid[y][x]];
      if (!color) continue;
      ctx.fillStyle = color;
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
