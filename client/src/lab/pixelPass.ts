import * as THREE from 'three';

/**
 * The single most important step for the retro look.
 *
 * The whole 3D scene renders into an offscreen target at a fixed GBA-scale
 * height, then blits to the canvas with nearest-neighbour filtering. That makes
 * the geometry itself chunk into real pixels rather than looking like smooth 3D
 * with a filter laid over the top. A light posterise and warm grade follow, to
 * keep the palette in FireRed/LeafGreen territory.
 */

/** Internal render height in pixels. Width follows the viewport aspect. */
const BASE_HEIGHT = 320;

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform float uLevels;
  uniform float uWarmth;
  varying vec2 vUv;

  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;

    // Posterise to a limited ramp so gradients band like era-appropriate art.
    c = floor(c * uLevels + 0.5) / uLevels;

    // Gentle warm grade toward the lab's cream/white interior.
    c = mix(c, c * vec3(1.06, 1.01, 0.94), uWarmth);

    // Very soft vignette to keep the eye on the middle of the room.
    vec2 d = vUv - 0.5;
    c *= 1.0 - dot(d, d) * 0.28;

    gl_FragColor = vec4(c, 1.0);
  }
`;

export class PixelPass {
  enabled = true;

  private target: THREE.WebGLRenderTarget;
  private readonly material: THREE.ShaderMaterial;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private width = 1;
  private height = 1;

  constructor(levels = 28, warmth = 0.18) {
    this.target = makeTarget(1, 1);

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uLevels: { value: levels },
        uWarmth: { value: warmth },
      },
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.quadScene.add(quad);
  }

  setSize(viewportWidth: number, viewportHeight: number): void {
    const height = BASE_HEIGHT;
    const width = Math.max(1, Math.round(height * (viewportWidth / viewportHeight)));
    if (width === this.width && height === this.height) return;

    this.width = width;
    this.height = height;
    this.target.dispose();
    this.target = makeTarget(width, height);
    this.material.uniforms.tDiffuse.value = this.target.texture;
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ): void {
    if (!this.enabled) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }
}

function makeTarget(width: number, height: number): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    stencilBuffer: false,
    type: THREE.UnsignedByteType,
  });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  target.texture.generateMipmaps = false;
  return target;
}
