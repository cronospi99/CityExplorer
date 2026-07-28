/**
 * Stage — renderer, lighting environment and the orbiting follow camera.
 *
 * Lighting is image-based: a small gradient sky is pre-filtered into an
 * environment map, so every surface picks up blue from above and green bounce
 * from the ground instead of a single flat ambient term. That, plus a warm key
 * light and soft shadows, is most of the difference between "coloured boxes"
 * and something that reads as a place.
 *
 * The camera orbits: drag to spin a full 360° around the player and tilt
 * between a low, almost-street-level view and a near top-down one. Movement
 * input is rotated to match, so "forward" always means "away from the camera".
 */

import {
  ACESFilmicToneMapping,
  AmbientLight,
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PCFSoftShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { FOG, PALETTE, SKY, mat, updateCutout } from './palette';

/** How far past the player the see-through hole reaches, in tiles. */
const CUTOUT_DEPTH_BEHIND = 3.4;

const MIN_PITCH = 0.28; // ~16°, a low three-quarter view
const MAX_PITCH = 1.28; // ~73°, almost overhead
const DEFAULT_PITCH = 0.66; // ~38°, the default "toy city" angle

export type Quality = 'low' | 'medium' | 'high';

function skyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new Color('#7fb6e6') },
      bottom: { value: new Color(SKY) },
    },
    vertexShader: `
      varying float vH;
      void main() {
        vH = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 bottom;
      varying float vH;
      void main() {
        gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.25, 0.6, vH)), 1.0);
      }`,
  });
}

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly sun: DirectionalLight;
  private sky: Mesh;

  /** Orbit state. */
  yaw = 0;
  pitch = DEFAULT_PITCH;
  zoom = 1;
  private yawVelocity = 0;
  private baseDistance = 30;

  private lookTarget = new Vector3();
  private desired = new Vector3();
  private probe = new Vector3();
  private forward = new Vector3();
  quality: Quality = 'high';

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(new Color(FOG));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;

    // Tight fog: at most camera angles the horizon is never in frame, so the
    // haze *is* the sky — distant blocks dissolve into it.
    this.scene.fog = new Fog(new Color(FOG), 24, 105);
    this.scene.background = new Color(FOG);

    this.sky = new Mesh(new SphereGeometry(260, 24, 14), skyMaterial());
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    // The city sits on an endless lawn: without it the blocks look like a
    // model on a table instead of a place that continues past the horizon.
    const ground = new PlaneGeometry(900, 900);
    ground.rotateX(-Math.PI / 2);
    const groundMesh = new Mesh(ground, mat(PALETTE.grassDark, { roughness: 1 }));
    groundMesh.position.y = -0.08;
    groundMesh.receiveShadow = false;
    this.scene.add(groundMesh);

    // Near plane well away from zero: the camera is never closer than ~10
    // units, and the extra depth precision is what stops window frames and
    // sills from flickering against the wall behind them.
    this.camera = new PerspectiveCamera(34, 1, 3, 600);

    this.sun = new DirectionalLight(0xfff2dc, 1.95);
    this.sun.position.set(-24, 42, 18);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 150;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.setShadowExtent(36);
    this.scene.add(this.sun, this.sun.target);

    // The environment map already supplies most of the ambient term. These two
    // only fill the very darkest faces; turning them up washes the city out.
    this.scene.add(new HemisphereLight(0xdff0ff, 0x86a06a, 0.28));
    this.scene.add(new AmbientLight(0xffffff, 0.04));
    this.buildEnvironment();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /**
   * Pre-filter a miniature sky + ground into an environment map. One call at
   * boot, and every MeshStandardMaterial in the city gets soft directional
   * ambient for free.
   */
  private buildEnvironment(): void {
    const pmrem = new PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new Scene();
    const dome = new Mesh(new SphereGeometry(40, 16, 10), skyMaterial());
    envScene.add(dome);
    const floor = new Mesh(
      new PlaneGeometry(200, 200).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: PALETTE.grass }),
    );
    floor.position.y = -4;
    envScene.add(floor);
    this.scene.environment = pmrem.fromScene(envScene, 0.04, 1, 100).texture;
    this.scene.environmentIntensity = 0.5;
    dome.geometry.dispose();
    floor.geometry.dispose();
    pmrem.dispose();
  }

  private setShadowExtent(half: number): void {
    const c = this.sun.shadow.camera;
    c.left = -half;
    c.right = half;
    c.top = half;
    c.bottom = -half;
    c.updateProjectionMatrix();
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') {
      this.renderer.shadowMap.enabled = false;
      this.renderer.setPixelRatio(Math.min(dpr, 1));
    } else if (q === 'medium') {
      this.renderer.shadowMap.enabled = true;
      this.sun.shadow.mapSize.set(1024, 1024);
      this.setShadowExtent(28);
      this.renderer.setPixelRatio(Math.min(dpr, 1.4));
    } else {
      this.renderer.shadowMap.enabled = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      this.setShadowExtent(36);
      this.renderer.setPixelRatio(Math.min(dpr, 2));
    }
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Phones are narrow: pull back a little so the street still reads.
    this.baseDistance = h > w ? 36 : 30;
  }

  setZoom(z: number): void {
    this.zoom = Math.min(1.8, Math.max(0.5, z));
  }

  /* ------------------------------ orbiting ------------------------------ */

  /** Drag deltas in pixels. */
  orbit(dx: number, dy: number): void {
    this.yaw -= dx * 0.006;
    this.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, this.pitch + dy * 0.004));
    this.yawVelocity = -dx * 0.006;
  }

  /** Let go after a flick and the view keeps spinning, then settles. */
  private applyMomentum(dt: number): void {
    if (Math.abs(this.yawVelocity) < 0.0004) {
      this.yawVelocity = 0;
      return;
    }
    this.yaw += this.yawVelocity * dt * 12;
    this.yawVelocity *= Math.pow(0.02, dt);
  }

  endOrbit(): void {
    // Momentum is already seeded by the last orbit() call.
  }

  resetView(): void {
    this.yaw = 0;
    this.pitch = DEFAULT_PITCH;
    this.yawVelocity = 0;
  }

  /**
   * Rotate a screen-relative movement axis into world space, so pressing W
   * always walks away from the camera whichever way the view is facing.
   */
  worldAxis(ix: number, iz: number): { x: number; z: number } {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return { x: c * ix + s * iz, z: -s * ix + c * iz };
  }

  private offset(out: Vector3): Vector3 {
    const dist = this.baseDistance * this.zoom;
    const horizontal = Math.cos(this.pitch) * dist;
    return out.set(Math.sin(this.yaw) * horizontal, Math.sin(this.pitch) * dist, Math.cos(this.yaw) * horizontal);
  }

  /** Snap the camera to the target without easing (used when a scene starts). */
  snapTo(x: number, z: number): void {
    this.lookTarget.set(x, 0, z);
    const o = this.offset(this.probe);
    this.camera.position.set(x + o.x, o.y, z + o.z);
    this.camera.lookAt(x, 1.2, z);
  }

  update(x: number, z: number, dt: number): void {
    this.applyMomentum(dt);
    this.lookTarget.lerp(this.desired.set(x, 0, z), 1 - Math.pow(0.0015, dt));
    const t = this.lookTarget;
    const o = this.offset(this.probe);
    this.camera.position.set(t.x + o.x, o.y, t.z + o.z);
    this.camera.lookAt(t.x, 1.2, t.z);

    // Keep the shadow frustum glued to the player so the shadow map is spent
    // entirely on what is on screen.
    this.sun.position.set(t.x - 24, 42, t.z + 18);
    this.sun.target.position.set(t.x, 0, t.z);
    this.sun.target.updateMatrixWorld();
    this.sky.position.set(t.x, 0, t.z);
  }

  /**
   * Feed the see-through shader: where the player is on screen, how deep, and
   * how big the hole should be.
   */
  syncCutout(x: number, y: number, z: number): void {
    const w = this.renderer.domElement.width;
    const h = this.renderer.domElement.height;

    this.probe.set(x, y, z).project(this.camera);
    const sx = (this.probe.x * 0.5 + 0.5) * w;
    const sy = (this.probe.y * 0.5 + 0.5) * h;

    // Depth cut-off placed a little way *behind* the player, so the far wall
    // of the building in the way disappears too. Cutting only in front would
    // leave its unlit interior showing through the hole.
    this.camera.getWorldDirection(this.forward);
    this.probe.set(x, y, z).addScaledVector(this.forward, CUTOUT_DEPTH_BEHIND).project(this.camera);

    updateCutout(sx, sy, this.probe.z * 0.5 + 0.5, Math.min(w, h) * 0.075);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
