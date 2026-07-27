/**
 * Stage — renderer, scene, lights and the follow camera.
 *
 * The camera stays axis-aligned on purpose: "turn left" in a citizen's
 * directions must mean *left on screen* and *left on the minimap*, otherwise
 * the language practice stops matching the world.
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
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { FOG, PALETTE, SKY, mat, updateCutout } from './palette';

/** Vertical sky gradient — the hazy horizon the reference look is built on. */
function skyDome(): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new Color('#8fc4ea') },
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
        gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.55, vH)), 1.0);
      }`,
  });
  const dome = new Mesh(new SphereGeometry(220, 24, 12), material);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  return dome;
}

/** How far past the player the see-through hole reaches, in tiles. */
const CUTOUT_DEPTH_BEHIND = 3.4;

export type Quality = 'low' | 'medium' | 'high';

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly sun: DirectionalLight;
  private sky: Mesh;

  /** Camera rig: distance and pitch give the "toy city" long-lens look. */
  private offset = new Vector3(0, 18, 24);
  private lookTarget = new Vector3();
  private desired = new Vector3();
  private probe = new Vector3();
  private forward = new Vector3();
  zoom = 1;
  quality: Quality = 'high';

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(new Color(FOG));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;

    // Tight fog: at this camera pitch the horizon is never in frame, so the
    // haze *is* the sky — distant blocks dissolve into it exactly like the
    // reference look.
    this.scene.fog = new Fog(new Color(FOG), 20, 68);
    this.scene.background = new Color(FOG);
    this.sky = skyDome();
    this.scene.add(this.sky);

    // The city sits on an endless lawn: without it the blocks look like a
    // model on a table instead of a place that continues past the horizon.
    const ground = new PlaneGeometry(600, 600);
    ground.rotateX(-Math.PI / 2);
    const groundMesh = new Mesh(ground, mat(PALETTE.grassDark));
    groundMesh.position.y = -0.06;
    groundMesh.renderOrder = -0.5;
    this.scene.add(groundMesh);

    this.camera = new PerspectiveCamera(32, 1, 0.5, 600);

    // Warm key light from the south-west, cool sky fill: the classic
    // low-poly "sunny afternoon" setup.
    this.sun = new DirectionalLight(0xfff1d8, 3.1);
    this.sun.position.set(-24, 40, 18);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 140;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.03;
    this.setShadowExtent(34);
    this.scene.add(this.sun, this.sun.target);

    this.scene.add(new HemisphereLight(0xdff0ff, 0x7f8f66, 0.95));
    this.scene.add(new AmbientLight(0xffffff, 0.18));

    this.resize();
    window.addEventListener('resize', () => this.resize());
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
      this.setShadowExtent(26);
      this.renderer.setPixelRatio(Math.min(dpr, 1.4));
    } else {
      this.renderer.shadowMap.enabled = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      this.setShadowExtent(34);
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
    // Phones are narrow: pull back a little so the street still reads.
    const portraitPull = h > w ? 1.25 : 1;
    this.offset.set(0, 18 * this.zoom * portraitPull, 24 * this.zoom * portraitPull);
    this.camera.updateProjectionMatrix();
  }

  setZoom(z: number): void {
    this.zoom = Math.min(1.7, Math.max(0.55, z));
    this.resize();
  }

  /** Snap the camera to the target without easing (used when a scene starts). */
  snapTo(x: number, z: number): void {
    this.lookTarget.set(x, 0, z);
    this.camera.position.set(x + this.offset.x, this.offset.y, z + this.offset.z);
    this.camera.lookAt(x, 1.2, z);
  }

  update(x: number, z: number, dt: number): void {
    this.lookTarget.lerp(this.desired.set(x, 0, z), 1 - Math.pow(0.0015, dt));
    const t = this.lookTarget;
    this.camera.position.set(t.x + this.offset.x, this.offset.y, t.z + this.offset.z);
    this.camera.lookAt(t.x, 1.2, t.z);

    // Keep the shadow frustum glued to the player so 2048² pixels are all
    // spent on what is actually on screen.
    this.sun.position.set(t.x - 24, 40, t.z + 18);
    this.sun.target.position.set(t.x, 0, t.z);
    this.sun.target.updateMatrixWorld();
    this.sky.position.set(t.x, 0, t.z);
  }

  /**
   * Feed the see-through shader: where the player is on screen, how deep, and
   * how big the hole should be. Radius scales with the drawing buffer so the
   * cut-out is the same physical size on a phone and on a 4K monitor.
   */
  syncCutout(x: number, y: number, z: number): void {
    const w = this.renderer.domElement.width;
    const h = this.renderer.domElement.height;

    // Screen position of the player.
    this.probe.set(x, y, z).project(this.camera);
    const sx = (this.probe.x * 0.5 + 0.5) * w;
    const sy = (this.probe.y * 0.5 + 0.5) * h;

    // Depth cut-off placed a little way *behind* the player, so the far wall
    // of the building in the way disappears too. Cutting only in front of the
    // player would leave its unlit interior showing through the hole.
    this.camera.getWorldDirection(this.forward);
    this.probe
      .set(x, y, z)
      .addScaledVector(this.forward, CUTOUT_DEPTH_BEHIND)
      .project(this.camera);

    updateCutout(sx, sy, this.probe.z * 0.5 + 0.5, Math.min(w, h) * 0.085);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
