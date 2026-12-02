import * as THREE from "three";
import { GlowPipeline } from "./post";
import { TRAIL_TEX_W, swordFrag, swordVert, trailFrag, trailVert } from "./shaders";
import { PALETTES, type PaletteKey } from "./palettes";
import { SHAPES, SHAPE_INDEX, type ShapeKey } from "./shapes";
import { buildFormation, formationBreath, type FormationKind, type FormationSlots } from "./formations";
import { BACKGROUND_INDEX, bgFrag, bgVert, type BackgroundKind } from "./backgrounds";
import { DEFAULT_NAME, buildText, type TextSlots } from "./text";

export type Mode =
  | "swarm"
  | "linear"
  | "snake"
  | "formation"
  | "name"
  | "rain"
  | "snow"
  | "meteor"
  | "fountain"
  | "tornado"
  | "gravity";

/** Environmental modes: swords don't gather/fire; a click sends a shockwave instead. */
export const AMBIENT_MODES: ReadonlySet<Mode> = new Set(["rain", "snow", "meteor", "fountain", "tornado", "gravity"]);
export type Launch = "all" | "groups" | "single";

export interface SwordSettings {
  count: number;
  trail: number; // history points per trail (0 = off)
  size: number;
  glow: number; // bloom strength
  speed: number;
  mode: Mode;
  formation: FormationKind;
  launch: Launch;
  groupSize: number;
  delay: number; // ms between groups
  palette: PaletteKey;
  shape: ShapeKey;
  background: BackgroundKind;
  bgLevel: number;
  // Snake
  wave: number; // lateral amplitude, px
  wavelength: number; // px along the body
  slither: number; // wave travel speed, rad/s
  spacing: number; // px between body segments
  thickness: number; // swords per body segment
  text: string; // Name mode: what the swords spell (empty = DEFAULT_NAME)
}

export const MAX_SWORDS = 4000;
export const MAX_TRAIL = 32;
const BASE_LEN = 30; // px, sword length at size 1, depth 1
const TAU = Math.PI * 2;
const CH = 4096; // cursor history samples (~34s at 120fps)
const MAX_FOLLOW_DELAY = 20; // s
const MAX_BURST_SPREAD = 3.5; // s, total time a staggered volley may take
const PATH = 32768; // snake path samples
const PATH_STEP = 5; // px between path samples
const PIXEL_BUDGET = 5_000_000; // device pixels; caps DPR on big/maximised windows
const ROWS = Math.ceil(MAX_SWORDS / TRAIL_TEX_W); // texture rows per sword-array (history slot / statics)
// Pixel-ratio ceilings the frame-time governor can step through on slower GPUs.
const DPR_LEVELS = [2, 1.75, 1.5, 1.25, 1, 0.75];
// Common display refresh intervals (ms), slowest first.
const REFRESH_MS = [60, 75, 90, 100, 120, 144, 165, 240].map((hz) => 1000 / hz);

const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

export class SwordEngine {
  private container: HTMLElement;
  private cursorEl: HTMLElement | null;
  private onFps?: (fps: number) => void;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private glow = new GlowPipeline();
  private ro: ResizeObserver;

  private swordGeo = new THREE.InstancedBufferGeometry();
  private trailGeo = new THREE.InstancedBufferGeometry();
  private swordMat: THREE.ShaderMaterial;
  private trailMat: THREE.ShaderMaterial;
  private bgMat: THREE.ShaderMaterial;
  private bgScene = new THREE.Scene();
  private bgTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private bgCompositeMat: THREE.ShaderMaterial;
  private aState: THREE.InstancedBufferAttribute;
  private aColor: THREE.InstancedBufferAttribute;
  private aMeta: THREE.InstancedBufferAttribute;
  // Trail history: one RGBA texel (x, y, age, 0) per sword per slot, MAX_TRAIL slots.
  private histTex = new THREE.DataTexture(new Float32Array(TRAIL_TEX_W * ROWS * MAX_TRAIL * 4), TRAIL_TEX_W, ROWS * MAX_TRAIL, THREE.RGBAFormat, THREE.FloatType);
  // Per-sword trail statics: rows [0, ROWS) colour + depth, rows [ROWS, 2*ROWS) half-width.
  private statTex = new THREE.DataTexture(new Float32Array(TRAIL_TEX_W * ROWS * 2 * 4), TRAIL_TEX_W, ROWS * 2, THREE.RGBAFormat, THREE.FloatType);

  // Per-sword simulation state (struct-of-arrays).
  private px = new Float32Array(MAX_SWORDS);
  private py = new Float32Array(MAX_SWORDS);
  private vx = new Float32Array(MAX_SWORDS);
  private vy = new Float32Array(MAX_SWORDS);
  private ang = new Float32Array(MAX_SWORDS);
  private depth = new Float32Array(MAX_SWORDS);
  private lenScale = new Float32Array(MAX_SWORDS);
  private seed = new Float32Array(MAX_SWORDS);
  private phase = new Float32Array(MAX_SWORDS);
  private orbR = new Float32Array(MAX_SWORDS);
  private orbW = new Float32Array(MAX_SWORDS);
  private offU = new Float32Array(MAX_SWORDS); // unit-disk offset for linear/snake
  private offV = new Float32Array(MAX_SWORDS);
  private maxSpd = new Float32Array(MAX_SWORDS);
  private steer = new Float32Array(MAX_SWORDS);
  private stiff = new Float32Array(MAX_SWORDS);
  private fall = new Float32Array(MAX_SWORDS);
  private free = new Float32Array(MAX_SWORDS); // >0: ballistic after launch
  private pending = new Float32Array(MAX_SWORDS).fill(-1); // >=0: seconds until launch
  private leaveDelay = new Float32Array(MAX_SWORDS);
  private wait = new Float32Array(MAX_SWORDS); // >0: parked off-screen until respawn
  private tu = new Float32Array(MAX_SWORDS); // tornado height 0..1
  private tth = new Float32Array(MAX_SWORDS); // tornado angle
  private alive = new Uint8Array(MAX_SWORDS);
  private colorIdx = new Uint8Array(MAX_SWORDS);
  private mixedShape = new Uint8Array(MAX_SWORDS);
  private shapeId = new Uint8Array(MAX_SWORDS);
  private trailAge = new Uint8Array(MAX_SWORDS); // frames of valid history, capped
  private fresh = new Uint8Array(MAX_SWORDS); // 1: history restarts this frame
  private head = 0;
  private simCount = 0; // highest alive index + 1 (active + leaving)

  // Per-group delayed cursor targets.
  private gx = new Float32Array(MAX_SWORDS);
  private gy = new Float32Array(MAX_SWORDS);
  private chT = new Float64Array(CH);
  private chX = new Float32Array(CH);
  private chY = new Float32Array(CH);
  private chHead = 0;
  private chLen = 0;

  // Snake: the cursor's path sampled by distance, with cumulative arc length.
  private pX = new Float32Array(PATH);
  private pY = new Float32Array(PATH);
  private pS = new Float64Array(PATH);
  private pHead = 0;
  private pLen = 0;
  private sgx = new Float32Array(MAX_SWORDS);
  private sgy = new Float32Array(MAX_SWORDS);
  private stx = new Float32Array(MAX_SWORDS);
  private sty = new Float32Array(MAX_SWORDS);

  private slots: FormationSlots | null = null;
  private slotsKind = "";
  private slotsN = -1;
  private slotsL = -1;
  private slotsR = -1;

  // Name mode: each sword's letter slot (offset from the name's centre) and its swirl in.
  private nameSlots: TextSlots | null = null;
  private nameKey = "";
  private nameBuiltAt = -1e9;
  private nameCx = 0;
  private nameCy = 0;
  private nmX = new Float32Array(MAX_SWORDS);
  private nmY = new Float32Array(MAX_SWORDS);
  private nmA = new Float32Array(MAX_SWORDS);
  private swT = new Float32Array(MAX_SWORDS).fill(-1); // seconds into the swirl; <0: settled
  private swD = new Float32Array(MAX_SWORDS); // swirl duration
  private swR0 = new Float32Array(MAX_SWORDS); // start, polar around the name's centre
  private swA0 = new Float32Array(MAX_SWORDS);
  private swRo = new Float32Array(MAX_SWORDS); // how far out the whirlpool carries it
  private insets = { left: 0, right: 0, top: 0, bottom: 0 };

  private W = 1;
  private H = 1;
  private rectLeft = 0;
  private rectTop = 0;
  private cursorDirty = false;
  private mx = 0;
  private my = 0;
  private clientX: number | null = null;
  private clientY: number | null = null;
  private lastMx = 0;
  private mvx = 0;
  private mvy = 0;
  private lastMy = 0;
  private wind = 0;
  private pressing = false;

  private settings: SwordSettings;
  private time = 0;
  private orbT = 0; // speed-scaled clock for orbits/rotation
  private motionT = 0; // shape animation clock (wing beats, spins)
  private bgT = 0; // backdrop animation clock
  private last = -1;
  private running = false;
  private fpsFrames = 0;
  private fpsTime = 0;
  private disposed = false;

  // prefers-reduced-motion: shape animations and the backdrop slow right down.
  private motionQuery: MediaQueryList | null = null;
  private motionScale = 1;

  // Frame-time governor: steps the pixel ratio down when the GPU can't keep up.
  private dprLevel = 0; // index into DPR_LEVELS (after the pixel budget cap)
  private intervals = new Float32Array(120);
  private intervalIdx = 0;
  private intervalCount = 0;
  private vsync = 1000 / 60;
  private emaInterval = 0;
  private emaSamples = 0;
  private slowFor = 0;
  private fastFor = 0;
  private settleUntil = 0;
  private lastDrop = -1e9;
  private lastRaise = -1e9;
  private raiseLocked = false;
  private dropLocked = false;
  private preDropInterval = 0; // averaged interval just before the last step down
  private judgeDropAt = 0; // when to check whether that step down helped

  constructor(
    container: HTMLElement,
    settings: SwordSettings,
    opts: { cursorEl?: HTMLElement | null; onFps?: (fps: number) => void } = {},
  ) {
    this.container = container;
    this.settings = { ...settings };
    this.cursorEl = opts.cursorEl ?? null;
    this.onFps = opts.onFps;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // shapes are anti-aliased analytically in their shaders
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x030508, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    const cs = this.renderer.domElement.style;
    cs.display = "block";
    cs.width = "100%";
    cs.height = "100%";
    cs.touchAction = "none";
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
    this.camera.position.z = 5;

    const quad = new THREE.PlaneGeometry(1, 1);

    // --- Backdrop (full-screen, drawn first) ---
    this.bgMat = new THREE.ShaderMaterial({
      vertexShader: bgVert,
      fragmentShader: bgFrag,
      uniforms: {
        uTime: { value: 0 },
        uHalf: { value: new THREE.Vector2(1, 1) },
        uKind: { value: 0 },
        uLevel: { value: 1 },
        uC1: { value: new THREE.Color() },
        uC2: { value: new THREE.Color() },
        uC3: { value: new THREE.Color() },
      },
      depthTest: false,
      depthWrite: false,
    });
    const fsQuad = new THREE.PlaneGeometry(2, 2);
    const bgMesh = new THREE.Mesh(fsQuad, this.bgMat);
    bgMesh.frustumCulled = false;
    this.bgScene.add(bgMesh);
    // The procedural backdrop is smooth, so it renders at CSS resolution (1/4 the pixels
    // on a retina screen) and is upscaled here; keeps the frame rate up.
    this.bgCompositeMat = new THREE.ShaderMaterial({
      uniforms: { tBg: { value: this.bgTarget.texture } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D tBg; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tBg, vUv).rgb, 1.0); }`,
      depthTest: false,
      depthWrite: false,
    });
    const bgComposite = new THREE.Mesh(fsQuad, this.bgCompositeMat);
    bgComposite.frustumCulled = false;
    bgComposite.renderOrder = -1;
    this.scene.add(bgComposite);

    // --- Trails (drawn first) ---
    // No per-instance attributes: the shader reads everything from histTex/statTex.
    this.trailGeo.index = quad.index;
    this.trailGeo.setAttribute("position", quad.getAttribute("position"));
    this.trailGeo.instanceCount = 0;
    for (const tex of [this.histTex, this.statTex]) {
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
    }

    this.trailMat = new THREE.ShaderMaterial({
      vertexShader: trailVert,
      fragmentShader: trailFrag,
      uniforms: {
        tHist: { value: this.histTex },
        tStat: { value: this.statTex },
        uSegs: { value: 1 },
        uHead: { value: 0 },
        uSlots: { value: MAX_TRAIL },
        uRows: { value: ROWS },
        uLen: { value: BASE_LEN },
        uGain: { value: 0.5 },
        uPx: { value: 0.5 },
      },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    const trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    trailMesh.frustumCulled = false;
    trailMesh.renderOrder = 0;
    this.scene.add(trailMesh);

    // --- Projectiles ---
    this.swordGeo.index = quad.index;
    this.swordGeo.setAttribute("position", quad.getAttribute("position"));
    this.aState = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SWORDS * 4), 4);
    this.aState.setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SWORDS * 3), 3);
    this.aMeta = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SWORDS * 4), 4);
    this.swordGeo.setAttribute("iState", this.aState);
    this.swordGeo.setAttribute("iColor", this.aColor);
    this.swordGeo.setAttribute("iMeta", this.aMeta);
    this.swordGeo.instanceCount = 0;

    this.swordMat = new THREE.ShaderMaterial({
      vertexShader: swordVert,
      fragmentShader: swordFrag,
      uniforms: { uLen: { value: BASE_LEN }, uGain: { value: 1 }, uTime: { value: 0 }, uPx: { value: 0.5 } },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    const swordMesh = new THREE.Mesh(this.swordGeo, this.swordMat);
    swordMesh.frustumCulled = false;
    swordMesh.renderOrder = 1;
    this.scene.add(swordMesh);

    // --- Post ---
    this.glow.strength = settings.glow;

    if (typeof window.matchMedia === "function") {
      this.motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.motionQuery.addEventListener("change", this.handleMotionPref);
      this.handleMotionPref();
    }

    this.initStatics();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    window.addEventListener("resize", this.handleWindowResize);

    window.addEventListener("pointermove", this.handleMove, { passive: true });
    window.addEventListener("pointerup", this.handleUp);
    window.addEventListener("pointercancel", this.handleUp);
    window.addEventListener("blur", this.handleUp);
    document.addEventListener("visibilitychange", this.handleVisibility);
    this.renderer.domElement.addEventListener("pointerdown", this.handleDown);

    for (let i = 0; i < this.settings.count; i++) this.spawn(i, true);
    this.simCount = this.settings.count;
    this.pushCursor(0);
    this.pushPath(this.mx, this.my, 0);
    this.start();
  }

  /** Drive the loop with setAnimationLoop so it can be fully stopped while the tab is hidden. */
  private start() {
    if (this.running || this.disposed) return;
    this.running = true;
    this.last = -1; // the first frame after (re)starting simulates no gap
    this.renderer.setAnimationLoop(this.frame);
  }

  private stop() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  // ---------------------------------------------------------------- public

  setSettings(next: Partial<SwordSettings>) {
    const prev = this.settings;
    const s = { ...prev, ...next };
    s.count = Math.max(1, Math.min(MAX_SWORDS, Math.round(s.count)));
    s.trail = Math.max(0, Math.min(MAX_TRAIL, Math.round(s.trail)));
    s.groupSize = Math.max(1, Math.round(s.groupSize));
    this.settings = s;

    if (s.count < prev.count) {
      // Removed swords fly off-screen, a few at a time, instead of vanishing.
      for (let i = s.count; i < prev.count; i++) {
        this.leaveDelay[i] = Math.random() * 0.45;
        this.pending[i] = -1;
      }
    } else if (s.count > prev.count) {
      // Added swords fly in from the edges; ones still leaving just turn around.
      for (let i = prev.count; i < s.count; i++) {
        if (!this.alive[i]) this.spawn(i, false);
        if (s.mode === "name") this.beginSwirl(i, true);
      }
      this.simCount = Math.max(this.simCount, s.count);
    }
    if (s.palette !== prev.palette) this.applyPalette();
    if (s.shape !== prev.shape) this.applyShape();
    this.glow.strength = s.glow;
    if (s.mode !== prev.mode) this.enterMode(s.mode);
    else if (s.mode === "name" && s.text !== prev.text) this.writeName();
    else if (s.mode === "snake" && (s.spacing !== prev.spacing || s.thickness !== prev.thickness || s.count !== prev.count)) {
      this.ensureSnakeLength();
    }
  }

  dispose() {
    this.stop();
    this.disposed = true;
    this.ro.disconnect();
    this.motionQuery?.removeEventListener("change", this.handleMotionPref);
    window.removeEventListener("resize", this.handleWindowResize);
    window.removeEventListener("pointermove", this.handleMove);
    window.removeEventListener("pointerup", this.handleUp);
    window.removeEventListener("pointercancel", this.handleUp);
    window.removeEventListener("blur", this.handleUp);
    document.removeEventListener("visibilitychange", this.handleVisibility);
    this.renderer.domElement.removeEventListener("pointerdown", this.handleDown);
    this.swordGeo.dispose();
    this.trailGeo.dispose();
    this.swordMat.dispose();
    this.trailMat.dispose();
    this.bgMat.dispose();
    this.bgCompositeMat.dispose();
    this.bgTarget.dispose();
    this.histTex.dispose();
    this.statTex.dispose();
    this.glow.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---------------------------------------------------------------- input

  /**
   * Pointer events only record the position (no layout reads, no style writes). The DOM
   * cursor is moved once per frame in frame(), in step with the swords that follow it.
   */
  private updateMouseFromClient() {
    if (this.clientX === null || this.clientY === null) return;
    const lx = this.clientX - this.rectLeft;
    const ly = this.clientY - this.rectTop;
    this.mx = lx - this.W / 2;
    this.my = this.H / 2 - ly;
    this.cursorDirty = true;
  }

  private handleMove = (e: PointerEvent) => {
    this.clientX = e.clientX;
    this.clientY = e.clientY;
    this.updateMouseFromClient();
  };

  private handleDown = (e: PointerEvent) => {
    this.handleMove(e);
    this.cursorEl?.classList.add("is-pressed");
    const mode = this.settings.mode;
    if (mode === "gravity") {
      this.pressing = true; // hold = repel
      return;
    }
    if (AMBIENT_MODES.has(mode)) {
      this.shockwave();
      return;
    }
    this.pressing = true;
    this.pending.fill(-1);
  };

  private handleUp = () => {
    this.cursorEl?.classList.remove("is-pressed");
    if (!this.pressing) return;
    this.pressing = false;
    if (!AMBIENT_MODES.has(this.settings.mode)) this.burst();
  };

  private handleWindowResize = () => this.resize();

  private handleVisibility = () => {
    if (document.hidden) {
      // Nothing to show: stop the loop entirely instead of rendering in the background.
      this.handleUp();
      this.stop();
    } else {
      this.resize();
      this.start(); // resets the clock, so the gap isn't simulated
    }
  };

  private handleMotionPref = () => {
    this.motionScale = this.motionQuery?.matches ? 0.3 : 1;
  };

  // ---------------------------------------------------------------- setup

  private initStatics() {
    for (let i = 0; i < MAX_SWORDS; i++) {
      const d = Math.pow(Math.random(), 0.7); // more near swords than far
      this.depth[i] = d;
      this.lenScale[i] = (0.5 + 0.75 * d) * (0.9 + Math.random() * 0.2);
      this.seed[i] = Math.random() * 1000;
      this.phase[i] = Math.random() * TAU;
      this.orbR[i] = 35 + Math.pow(Math.random(), 0.75) * 165;
      this.orbW[i] = (0.5 + Math.random() * 1.6) * (Math.random() < 0.5 ? -1 : 1);
      const oa = Math.random() * TAU;
      const or = Math.sqrt(Math.random());
      this.offU[i] = Math.cos(oa) * or;
      this.offV[i] = Math.sin(oa) * or;
      this.maxSpd[i] = (550 + Math.random() * 900) * (0.75 + 0.45 * d);
      this.steer[i] = 2.2 + Math.random() * 4.5;
      this.stiff[i] = 35 + Math.random() * 50;
      this.fall[i] = (380 + Math.random() * 380) * (0.45 + 1.0 * d);
      this.colorIdx[i] = Math.floor(Math.random() * 60); // modulo palette length
      this.mixedShape[i] = Math.floor(Math.random() * SHAPES.length);
      this.aMeta.setXYZW(i, d, this.lenScale[i], 0, this.seed[i]);
    }
    this.applyPalette();
    this.applyShape();
  }

  /** Per-sword trail colour, depth and width, read by the trail shader. */
  private writeTrailStatics() {
    const col = this.aColor.array as Float32Array;
    const st = this.statTex.image.data as Float32Array;
    const off = TRAIL_TEX_W * ROWS * 4;
    for (let i = 0; i < MAX_SWORDS; i++) {
      const sh = SHAPES[this.shapeId[i]];
      st[i * 4] = col[i * 3];
      st[i * 4 + 1] = col[i * 3 + 1];
      st[i * 4 + 2] = col[i * 3 + 2];
      st[i * 4 + 3] = this.depth[i];
      st[off + i * 4] = this.lenScale[i] * sh.scale * sh.trail;
    }
    this.statTex.needsUpdate = true;
  }

  private applyPalette() {
    const cols = PALETTES[this.settings.palette].colors.map((c) => new THREE.Color(c));
    for (let i = 0; i < MAX_SWORDS; i++) {
      const c = cols[this.colorIdx[i] % cols.length];
      this.aColor.setXYZ(i, c.r, c.g, c.b);
    }
    this.aColor.needsUpdate = true;
    this.writeTrailStatics();
    const u = this.bgMat.uniforms;
    (u.uC1.value as THREE.Color).copy(cols[0]);
    (u.uC2.value as THREE.Color).copy(cols[1 % cols.length]);
    (u.uC3.value as THREE.Color).copy(cols[2 % cols.length]);
  }

  private applyShape() {
    const fixed = SHAPE_INDEX[this.settings.shape] ?? 0;
    const mixed = this.settings.shape === "mixed";
    for (let i = 0; i < MAX_SWORDS; i++) {
      const id = mixed ? this.mixedShape[i] : fixed;
      this.shapeId[i] = id;
      this.aMeta.setZ(i, id);
    }
    this.aMeta.needsUpdate = true;
    this.writeTrailStatics();
  }

  /** Bring sword i to life: scattered on screen (initial load) or just outside an edge. */
  private spawn(i: number, scatter: boolean) {
    const hw = this.W / 2;
    const hh = this.H / 2;
    if (scatter) {
      this.px[i] = (Math.random() - 0.5) * this.W * 1.1;
      this.py[i] = (Math.random() - 0.5) * this.H * 1.1;
    } else {
      const m = 60;
      const side = Math.floor(Math.random() * 4);
      const u = Math.random() - 0.5;
      if (side === 0) {
        this.px[i] = -hw - m;
        this.py[i] = u * this.H;
      } else if (side === 1) {
        this.px[i] = hw + m;
        this.py[i] = u * this.H;
      } else if (side === 2) {
        this.px[i] = u * this.W;
        this.py[i] = hh + m;
      } else {
        this.px[i] = u * this.W;
        this.py[i] = -hh - m;
      }
    }
    // Initial heading: towards the cursor.
    this.ang[i] = Math.atan2(this.my - this.py[i], this.mx - this.px[i]);
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.free[i] = 0;
    this.pending[i] = -1;
    this.wait[i] = 0;
    this.alive[i] = 1;
    this.resetHistory(i);
  }

  private kill(i: number) {
    this.alive[i] = 0;
    this.wait[i] = 0;
    this.px[i] = 1e6;
    this.py[i] = 1e6;
    this.resetHistory(i);
  }

  private backOffset(i: number) {
    const sh = SHAPES[this.shapeId[i]];
    return BASE_LEN * this.settings.size * this.lenScale[i] * sh.scale * sh.back;
  }

  /** Start the trail over (spawn / teleport): older history points stop being drawn. */
  private resetHistory(i: number) {
    this.fresh[i] = 1;
    this.trailAge[i] = 0;
  }

  private resize() {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    // Re-read DPR every time (browser zoom / moving between displays changes it) and
    // cap total pixels so a maximised window on a big screen stays smooth.
    // Quantised to 0.25 steps so zooming doesn't reallocate every buffer on every step.
    const r = this.container.getBoundingClientRect();
    this.rectLeft = r.left;
    this.rectTop = r.top;
    const raw = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / (w * h)), DPR_LEVELS[this.dprLevel]);
    const dpr = Math.max(0.75, Math.floor(raw * 4) / 4);
    const changed = w !== this.W || h !== this.H || Math.abs(dpr - this.renderer.getPixelRatio()) > 0.01;
    if (!changed) return;
    this.W = w;
    this.H = h;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    // Run bloom at (at most) CSS resolution: its blur radius is measured in texels, so
    // tying it to device pixels made the glow grow/pulse whenever zoom changed the DPR.
    const bs = Math.min(1, dpr);
    const bw = Math.max(1, Math.round(w * bs));
    const bh = Math.max(1, Math.round(h * bs));
    this.glow.setSize(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)), bw, bh);
    this.bgTarget.setSize(bw, bh);
    (this.bgMat.uniforms.uHalf.value as THREE.Vector2).set(w / 2, h / 2);
    this.trailMat.uniforms.uPx.value = 1 / dpr;
    this.swordMat.uniforms.uPx.value = 1 / dpr;
    // Reallocating buffers costs a frame or two; don't let the governor read that as slowness.
    this.settleUntil = performance.now() + 1000;
    this.camera.left = -w / 2;
    this.camera.right = w / 2;
    this.camera.top = h / 2;
    this.camera.bottom = -h / 2;
    this.camera.updateProjectionMatrix();
    this.updateMouseFromClient();
    // Render immediately so there's no stretched/blank frame mid-resize.
    if (this.simCount > 0) this.renderFrame();
  }

  // ---------------------------------------------------------------- cursor history

  private pushCursor(t: number) {
    this.chHead = (this.chHead + 1) % CH;
    this.chT[this.chHead] = t;
    this.chX[this.chHead] = this.mx;
    this.chY[this.chHead] = this.my;
    this.chLen = Math.min(CH, this.chLen + 1);
  }

  /** Fill gx/gy with the cursor position each group should chase (group g lags g*delay). */
  private computeGroupTargets(G: number, delaySec: number) {
    const t = this.time;
    let idx = this.chHead;
    let walked = 0;
    for (let g = 0; g < G; g++) {
      const tq = t - Math.min(g * delaySec, MAX_FOLLOW_DELAY);
      while (walked < this.chLen - 1 && this.chT[idx] > tq) {
        idx = (idx - 1 + CH) % CH;
        walked++;
      }
      if (walked > 0 && this.chT[idx] <= tq) {
        const nxt = (idx + 1) % CH;
        const span = this.chT[nxt] - this.chT[idx];
        const a = span > 1e-6 ? (tq - this.chT[idx]) / span : 0;
        this.gx[g] = this.chX[idx] + (this.chX[nxt] - this.chX[idx]) * a;
        this.gy[g] = this.chY[idx] + (this.chY[nxt] - this.chY[idx]) * a;
      } else {
        this.gx[g] = this.chX[idx];
        this.gy[g] = this.chY[idx];
      }
    }
  }

  private groupSize(n: number) {
    const { launch, groupSize } = this.settings;
    return launch === "all" ? Math.max(1, n) : launch === "single" ? 1 : groupSize;
  }

  private delaySec() {
    return this.settings.launch === "all" ? 0 : this.settings.delay / 1000;
  }

  // ---------------------------------------------------------------- modes

  private enterMode(mode: Mode) {
    this.pressing = false;
    this.pending.fill(-1);
    const sim = this.simCount;
    if (mode === "tornado") {
      for (let i = 0; i < sim; i++) {
        this.tu[i] = Math.random();
        this.tth[i] = Math.random() * TAU;
      }
    }
    if (mode === "gravity") {
      for (let i = 0; i < sim; i++) {
        if (!this.alive[i] || this.wait[i] > 0) continue;
        this.setOrbitalVelocity(i);
      }
    }
    if (mode === "snake") this.seedSnakePath();
    // Parked meteor/fountain swords come back promptly in other modes.
    if (mode !== "fountain" && mode !== "meteor") {
      for (let i = 0; i < sim; i++) if (this.wait[i] > 0) this.wait[i] = Math.random() * 0.3;
    }
    if (mode === "name") this.writeName();
  }

  // ---------------------------------------------------------------- name

  /** Screen space covered by the UI (CSS px). The name is centred in what's left. */
  setInsets(next: { left: number; right: number; top: number; bottom: number }) {
    this.insets = { ...next };
  }

  /** Scatter the name into the whirlpool and spell it again. */
  replayName() {
    if (this.settings.mode === "name") this.writeName();
  }

  /** Lay the name out for the current screen; rebuild the slots when the text, count or space changes. */
  private ensureName(n: number, force = false) {
    const { left, right, top, bottom } = this.insets;
    const areaW = Math.max(120, this.W - left - right);
    const areaH = Math.max(120, this.H - top - bottom);
    this.nameCx = -this.W / 2 + left + areaW / 2;
    this.nameCy = this.H / 2 - top - areaH / 2;
    const text = this.settings.text.trim() || DEFAULT_NAME;
    const boxW = Math.round(areaW * (areaW < 700 ? 0.92 : 0.84));
    const boxH = Math.round(areaH * 0.62);
    const key = `${text}|${n}|${boxW}|${boxH}`;
    if (key === this.nameKey && this.nameSlots) return;
    // Window drags and slider scrubs change the key every frame: re-lay out a few times a second at most.
    if (!force && this.nameSlots && this.time - this.nameBuiltAt < 0.25) return;
    this.nameSlots = buildText(text, n, boxW, boxH);
    this.nameKey = key;
    this.nameBuiltAt = this.time;
    this.assignName(n);
  }

  /**
   * Hand out letter slots by angle around the name's centre: the k-th sword going
   * round gets the k-th slot going round. Everyone then turns about the same amount,
   * so the whirlpool rotates as one instead of swords cutting across each other.
   */
  private assignName(n: number) {
    const T = this.nameSlots;
    if (!T) return;
    const byAngle = (angleOf: (k: number) => number) => {
      const keys = new Float32Array(n);
      for (let k = 0; k < n; k++) keys[k] = angleOf(k);
      return Array.from({ length: n }, (_, k) => k).sort((a, b) => keys[a] - keys[b]);
    };
    const swords = byAngle((i) => Math.atan2(this.py[i] - this.nameCy, this.px[i] - this.nameCx));
    const slots = byAngle((k) => Math.atan2(T.y[k], T.x[k]));
    for (let k = 0; k < n; k++) {
      const i = swords[k];
      const j = slots[k];
      this.nmX[i] = T.x[j];
      this.nmY[i] = T.y[j];
      this.nmA[i] = T.ang[j];
    }
  }

  /** Spell the current text: everyone swirls in from where they are now. */
  private writeName() {
    const n = this.settings.count;
    this.ensureName(n, true);
    this.assignName(n);
    this.pressing = false;
    this.pending.fill(-1);
    for (let i = 0; i < n; i++) {
      if (!this.alive[i] || this.wait[i] > 0) continue;
      this.free[i] = 0;
      this.beginSwirl(i, false);
    }
  }

  /**
   * Start sword i on its swirl: out into a whirlpool that fills the screen, round the
   * name's centre, and in to its letter. Letters on the left land first, so the name
   * appears to be written. `quick` is the shorter return after a scatter.
   */
  private beginSwirl(i: number, quick: boolean) {
    const dx = this.px[i] - this.nameCx;
    const dy = this.py[i] - this.nameCy;
    this.swR0[i] = Math.hypot(dx, dy);
    this.swA0[i] = Math.atan2(dy, dx);
    this.swRo[i] = (0.38 + 0.55 * Math.random()) * Math.hypot(this.W, this.H) * 0.5;
    const T = this.nameSlots;
    const span = T ? T.maxX - T.minX : 0;
    const across = span > 1 ? Math.min(1, Math.max(0, (this.nmX[i] - T!.minX) / span)) : Math.random();
    const base = this.motionScale < 1 ? 1.1 : quick ? 1.5 : 2.1;
    this.swD[i] = base * (0.8 + 0.3 * Math.random()) + (quick ? 0.5 : 0.9) * across;
    this.swT[i] = 0;
  }

  private gravityG() {
    return 9e6 * this.settings.speed * this.settings.speed;
  }

  private setOrbitalVelocity(i: number) {
    const dx = this.px[i] - this.mx;
    const dy = this.py[i] - this.my;
    const r = Math.hypot(dx, dy) + 1;
    const soft = 50;
    const r2 = r * r + soft * soft;
    const v = Math.sqrt((this.gravityG() * r * r) / (r2 * Math.sqrt(r2))) * (0.85 + Math.random() * 0.3);
    const dir = this.seed[i] % 1 < 0.88 ? 1 : -1; // mostly one way, like a galaxy
    this.vx[i] = (-dy / r) * v * dir;
    this.vy[i] = (dx / r) * v * dir;
  }

  private park(i: number, delay: number) {
    this.px[i] = 1e6;
    this.py[i] = 1e6;
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.wait[i] = Math.max(0.0001, delay);
    this.resetHistory(i);
  }

  /** Bring a parked sword back in the way the current mode wants. */
  private respawnAmbient(i: number) {
    const { mode, size, speed } = this.settings;
    const sq = Math.sqrt(size);
    const hw = this.W / 2;
    const hh = this.H / 2;
    this.wait[i] = 0;
    this.free[i] = 0;
    if (mode === "fountain") {
      const a = Math.PI / 2 + (Math.random() - 0.5) * 0.75;
      const sp = (650 + Math.random() * 700) * (0.7 + 0.5 * this.depth[i]) * speed * sq;
      this.px[i] = this.mx + (Math.random() - 0.5) * 8;
      this.py[i] = this.my + (Math.random() - 0.5) * 8;
      this.vx[i] = Math.cos(a) * sp + this.mvx * 0.25;
      this.vy[i] = Math.sin(a) * sp + this.mvy * 0.25;
    } else if (mode === "meteor") {
      const t = Math.random() * (this.W + this.H);
      if (t < this.W) {
        this.px[i] = -hw + t + this.W * 0.35;
        this.py[i] = hh + 40;
      } else {
        this.px[i] = hw + 40;
        this.py[i] = hh - (t - this.W);
      }
      const sp = this.meteorSpeed(i);
      this.vx[i] = -0.86 * sp;
      this.vy[i] = -0.51 * sp;
    } else if (mode === "rain" || mode === "snow") {
      this.px[i] = (Math.random() - 0.5) * (this.W + 200);
      this.py[i] = hh + 30 + Math.random() * 200;
      this.vx[i] = 0;
      this.vy[i] = mode === "rain" ? -this.fall[i] * sq * speed : -40;
    } else {
      this.spawn(i, false);
      if (mode === "name") this.beginSwirl(i, true);
      return;
    }
    this.ang[i] = Math.atan2(this.vy[i], this.vx[i]);
    this.alive[i] = 1;
    this.resetHistory(i);
  }

  private meteorSpeed(i: number) {
    const s = this.settings;
    return (900 + (this.seed[i] % 1) * 900) * (0.5 + 0.8 * this.depth[i]) * s.speed * Math.sqrt(s.size);
  }

  // ---------------------------------------------------------------- snake path

  private pushPath(x: number, y: number, ds: number) {
    const prevS = this.pLen > 0 ? this.pS[this.pHead] : 0;
    this.pHead = (this.pHead + 1) % PATH;
    this.pX[this.pHead] = x;
    this.pY[this.pHead] = y;
    this.pS[this.pHead] = prevS + ds;
    this.pLen = Math.min(PATH, this.pLen + 1);
  }

  /** Sample the cursor path by distance (not time), so the body stays laid out when you stop. */
  private updatePath() {
    const lx = this.pX[this.pHead];
    const ly = this.pY[this.pHead];
    const d = Math.hypot(this.mx - lx, this.my - ly);
    if (d < PATH_STEP) return;
    const steps = Math.ceil(d / PATH_STEP);
    for (let k = 1; k <= steps; k++) {
      this.pushPath(lx + ((this.mx - lx) * k) / steps, ly + ((this.my - ly) * k) / steps, d / steps);
    }
  }

  private snakeBodyLength() {
    const s = this.settings;
    return (Math.ceil(Math.max(this.simCount, s.count) / Math.max(1, s.thickness)) + 2) * s.spacing;
  }

  /** Start the snake coiled up around the cursor (a spiral path ending at the cursor). */
  private seedSnakePath() {
    const need = this.snakeBodyLength() + 60;
    // Coils far enough apart that the wave doesn't make neighbouring loops overlap.
    const s = this.settings;
    const b = Math.max(30, s.wave * 2.4 + s.thickness * 6 + 12) / TAU;
    const thMax = Math.sqrt((2 * need) / b);
    const rot = Math.random() * TAU;
    this.pLen = 0;
    let first = true;
    let lx = 0;
    let ly = 0;
    for (let th = thMax; th > 0.4; th -= PATH_STEP / (b * Math.max(th, 1))) {
      const x = this.mx + b * th * Math.cos(th + rot);
      const y = this.my + b * th * Math.sin(th + rot);
      this.pushPath(x, y, first ? 0 : Math.hypot(x - lx, y - ly));
      first = false;
      lx = x;
      ly = y;
    }
    this.pushPath(this.mx, this.my, first ? 0 : Math.hypot(this.mx - lx, this.my - ly));
  }

  private ensureSnakeLength() {
    const have = this.pLen > 0 ? this.pS[this.pHead] - this.pS[(this.pHead - this.pLen + 1 + PATH) % PATH] : 0;
    // Only re-coil when the path is far too short; otherwise the tail just extends as you move.
    if (have < this.snakeBodyLength() * 0.3) this.seedSnakePath();
  }

  /** Position + head-ward tangent of each body segment g at arc distance g*spacing behind the cursor. */
  private computeSnakeTargets(G: number, spacing: number) {
    const hx = this.pX[this.pHead];
    const hy = this.pY[this.pHead];
    const tailGap = Math.hypot(this.mx - hx, this.my - hy);
    const headS = this.pS[this.pHead] + tailGap;
    let idx = this.pHead;
    let walked = 0;
    let lastTx = 0;
    let lastTy = 1;
    for (let g = 0; g < G; g++) {
      const s = headS - g * spacing;
      let x: number, y: number, tx: number, ty: number;
      if (s >= this.pS[this.pHead]) {
        const a = tailGap > 1e-6 ? (s - this.pS[this.pHead]) / tailGap : 1;
        x = hx + (this.mx - hx) * a;
        y = hy + (this.my - hy) * a;
        tx = this.mx - hx;
        ty = this.my - hy;
      } else {
        while (walked < this.pLen - 1 && this.pS[idx] > s) {
          idx = (idx - 1 + PATH) % PATH;
          walked++;
        }
        const nxt = (idx + 1) % PATH;
        tx = this.pX[nxt] - this.pX[idx];
        ty = this.pY[nxt] - this.pY[idx];
        if (walked > 0 && this.pS[idx] <= s) {
          const span = this.pS[nxt] - this.pS[idx];
          const a = span > 1e-6 ? (s - this.pS[idx]) / span : 0;
          x = this.pX[idx] + tx * a;
          y = this.pY[idx] + ty * a;
        } else {
          x = this.pX[idx];
          y = this.pY[idx];
        }
      }
      const tl = Math.hypot(tx, ty);
      if (tl > 1e-4) {
        tx /= tl;
        ty /= tl;
        lastTx = tx;
        lastTy = ty;
      } else {
        tx = lastTx;
        ty = lastTy;
      }
      this.sgx[g] = x;
      this.sgy[g] = y;
      this.stx[g] = tx;
      this.sty[g] = ty;
    }
  }

  // ---------------------------------------------------------------- actions

  private burst() {
    const n = this.settings.count;
    const gs = this.groupSize(n);
    const G = Math.ceil(n / gs);
    const d = this.delaySec();
    const spread = (G - 1) * d;
    const scale = spread > MAX_BURST_SPREAD ? MAX_BURST_SPREAD / spread : 1;
    for (let i = 0; i < n; i++) {
      if (!this.alive[i]) continue;
      this.pending[i] = Math.floor(i / gs) * d * scale;
    }
  }

  private launch(i: number, cx: number, cy: number) {
    let dx = this.px[i] - cx;
    let dy = this.py[i] - cy;
    let d = Math.hypot(dx, dy);
    if (d < 1) {
      const a = Math.random() * TAU;
      dx = Math.cos(a);
      dy = Math.sin(a);
      d = 1;
    }
    dx /= d;
    dy /= d;
    const sp = (800 + Math.random() * 1200) * (0.6 + 0.6 * this.depth[i]) * this.settings.speed;
    const swirl = 0.15 * sp;
    this.vx[i] = dx * sp - dy * swirl;
    this.vy[i] = dy * sp + dx * swirl;
    this.free[i] = 0.35 + Math.random() * 0.55;
    this.pending[i] = -1;
  }

  private shockwave() {
    const R = 340;
    for (let i = 0; i < this.simCount; i++) {
      if (!this.alive[i]) continue;
      const dx = this.px[i] - this.mx;
      const dy = this.py[i] - this.my;
      const d = Math.hypot(dx, dy);
      if (d > R || d < 0.001) continue;
      const k = (1 - d / R) * 2200;
      this.vx[i] += (dx / d) * k;
      this.vy[i] += (dy / d) * k;
    }
  }

  // ---------------------------------------------------------------- loop

  private frame = (now: number) => {
    if (this.disposed) return;
    const interval = this.last < 0 ? 0 : now - this.last;
    const dt = Math.min(1 / 30, Math.max(1 / 240, interval / 1000 || 1 / 120));
    this.last = now;
    this.time += dt;
    this.orbT += dt * this.settings.speed;
    this.motionT += dt * this.motionScale;
    this.bgT += dt * (this.motionScale < 1 ? 0.35 : 1);

    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.onFps?.(Math.round(this.fpsFrames / this.fpsTime));
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    if (interval > 0) this.govern(now, interval);

    // The DOM cursor moves in the same frame as the swords chasing it.
    if (this.cursorDirty && this.cursorEl && this.clientX !== null && this.clientY !== null) {
      this.cursorEl.style.transform = `translate3d(${this.clientX - this.rectLeft}px, ${this.clientY - this.rectTop}px, 0)`;
      this.cursorDirty = false;
    }

    this.step(dt);
    this.writeBuffers();
    this.renderFrame();
  };

  /**
   * Frame-time governor. If frames keep missing the display's refresh (the GPU can't
   * fill this many pixels in time), step the pixel ratio down one notch; step back up
   * after a long stretch of headroom. Smooth motion matters more than the last bit of
   * sharpness, and a stutter reads as flicker.
   */
  private govern(now: number, interval: number) {
    if (interval > 100 || now < this.settleUntil) return; // tab switch, GC pause, resize
    this.intervals[this.intervalIdx] = interval;
    this.intervalIdx = (this.intervalIdx + 1) % this.intervals.length;
    this.intervalCount = Math.min(this.intervals.length, this.intervalCount + 1);
    if (this.intervalCount < this.intervals.length) return;
    if (this.intervalIdx % 30 === 0) {
      // The display's frame interval: the low end of recent intervals (10th percentile).
      // Snapped to a standard rate, so a GPU that never reaches the refresh rate (steady
      // 50 fps on a 60 Hz screen) still reads as slow.
      const sorted = Array.from(this.intervals).sort((a, b) => a - b);
      const low = sorted[Math.floor(sorted.length * 0.1)] * 1.04;
      this.vsync = REFRESH_MS.find((ms) => ms <= low) ?? low;
    }
    // Averaged, so a GPU-bound loop alternating fast and missed frames reads as slow.
    this.emaInterval = this.emaInterval ? this.emaInterval * 0.92 + interval * 0.08 : interval;
    this.emaSamples++;
    const sec = interval / 1000;
    const load = this.emaInterval / this.vsync;
    this.slowFor = load > 1.22 ? this.slowFor + sec : Math.max(0, this.slowFor - sec * 2);
    this.fastFor = load < 1.08 ? this.fastFor + sec : 0;

    // Did the last step down help? If frames are no faster, the bottleneck is the CPU,
    // not pixels: undo it and stop trading sharpness for nothing.
    if (this.judgeDropAt && now > this.judgeDropAt && this.emaSamples > 45) {
      this.judgeDropAt = 0;
      if (this.emaInterval > this.preDropInterval * 0.93) {
        this.dropLocked = true;
        this.raiseLocked = true;
        this.setDprLevel(this.dprLevel - 1, now);
        return;
      }
    }

    const floor = DPR_LEVELS.length - 1;
    if (!this.dropLocked && this.slowFor > 1.5 && this.dprLevel < floor && now - this.lastDrop > 3000) {
      if (now - this.lastRaise < 6000) this.raiseLocked = true; // raising didn't hold: stay down
      // Skip levels at or above the current pixel ratio (the pixel budget may already cap it).
      const current = this.renderer.getPixelRatio();
      let next = this.dprLevel + 1;
      while (next < floor && DPR_LEVELS[next] >= current) next++;
      if (DPR_LEVELS[next] >= current) return;
      this.preDropInterval = this.emaInterval;
      this.setDprLevel(next, now);
      this.lastDrop = now;
      this.judgeDropAt = now + 2500;
    } else if (!this.raiseLocked && this.dprLevel > 0 && this.fastFor > 10 && now - this.lastDrop > 15000) {
      this.setDprLevel(this.dprLevel - 1, now);
      this.lastRaise = now;
    }
  }

  private setDprLevel(level: number, now: number) {
    this.dprLevel = level;
    this.slowFor = 0;
    this.fastFor = 0;
    this.intervalCount = 0;
    this.emaInterval = 0;
    this.emaSamples = 0;
    this.settleUntil = now + 1000;
    this.W = -1; // force resize() to re-apply the size and pixel ratio
    this.resize();
  }

  private renderFrame() {
    const r = this.renderer;
    r.setRenderTarget(this.bgTarget);
    r.render(this.bgScene, this.camera);
    r.setRenderTarget(this.glow.sceneTarget);
    r.render(this.scene, this.camera);
    this.glow.render(r);
  }

  private ensureSlots(n: number, L: number) {
    const kind = this.settings.formation;
    const R = Math.min(L * 0.42 * Math.sqrt(n) + L, Math.min(this.W, this.H) * 0.44);
    // Compare numbers, not a formatted key string: this runs every frame.
    if (!this.slots || kind !== this.slotsKind || n !== this.slotsN || Math.abs(L - this.slotsL) > 0.005 || Math.abs(R - this.slotsR) > 0.05) {
      this.slots = buildFormation(kind, n, L, R);
      this.slotsKind = kind;
      this.slotsN = n;
      this.slotsL = L;
      this.slotsR = R;
    }
    return this.slots;
  }

  private step(dt: number) {
    const s = this.settings;
    const { count: n, mode, size, speed } = s;
    const t = this.time;
    const ot = this.orbT;
    const { px, py, vx, vy, ang } = this;
    const mx = this.mx;
    const my = this.my;
    const sim = this.simCount;
    const sqSize = Math.sqrt(size);
    const ambient = AMBIENT_MODES.has(mode);

    this.pushCursor(t);
    const gs = this.groupSize(n);
    const G = Math.max(1, Math.ceil(sim / gs));
    this.computeGroupTargets(G, this.delaySec());

    const thick = Math.max(1, s.thickness);
    if (mode === "snake") {
      this.updatePath();
      this.computeSnakeTargets(Math.ceil(sim / thick), s.spacing);
    }

    // Smoothed cursor velocity -> wind for rain/snow, inheritance for fountain.
    const instMvx = (mx - this.lastMx) / dt;
    const instMvy = (my - this.lastMy) / dt;
    this.lastMx = mx;
    this.lastMy = my;
    const mk = 1 - Math.exp(-dt * 8);
    this.mvx += (instMvx - this.mvx) * mk;
    this.mvy += (instMvy - this.mvy) * mk;
    const windTarget = Math.max(-520, Math.min(520, this.mvx * 0.4));
    this.wind += (windTarget - this.wind) * (1 - Math.exp(-dt * 2.5));

    const L = BASE_LEN * size;
    if (mode === "name") {
      // Opening straight into Name mode: write it on the first frame, once the UI insets are known.
      if (!this.nameSlots) this.writeName();
      else this.ensureName(n);
    }
    const ncx = this.nameCx;
    const ncy = this.nameCy;
    const calm = this.motionScale < 1; // reduced motion: glide straight in, no whirlpool
    const repelR = 70 * sqSize;
    const hasPointer = this.clientX !== null;
    const following = mode === "swarm" || mode === "linear" || mode === "snake";
    const formationAll = mode === "formation" || (following && this.pressing);
    const slots = this.ensureSlots(n, L);
    const breath = formationBreath(s.formation, ot);
    const spread = Math.min(2.4, Math.max(0.6, Math.sqrt(n / 600))) * sqSize;
    const linR = Math.min(L * 0.17 * Math.sqrt(n) + L, Math.min(this.W, this.H) * 0.4);

    // Snake wave.
    const waveK = TAU / Math.max(20, s.wavelength);
    const waveEnvLen = Math.max(20, s.wavelength) * 0.5;
    const snakeK = 180 * speed * speed;
    const snakeDamp = 2 * Math.sqrt(snakeK);

    // Tornado funnel.
    const torR0 = 14 * sqSize;
    const torR1 = Math.min(this.W, this.H) * 0.33;
    const torH = this.H * 0.8;

    const gravG = this.gravityG();
    const gravSign = this.pressing ? -1.6 : 1;
    const fountainG = 1500 * speed * speed * sqSize;

    const relaxAngFly = 1 - Math.exp(-dt * 14);
    const relaxAngForm = 1 - Math.exp(-dt * 9);
    const halfW = this.W / 2;
    const halfH = this.H / 2;
    const killMargin = 220;

    for (let i = 0; i < sim; i++) {
      if (!this.alive[i]) continue;

      // Parked off-screen (meteor/fountain gaps): wait, then come back.
      if (this.wait[i] > 0) {
        this.wait[i] -= dt;
        if (this.wait[i] > 0) continue;
        if (i >= n) {
          this.kill(i);
          continue;
        }
        this.respawnAmbient(i);
        continue;
      }

      let x = px[i];
      let y = py[i];
      let ux = vx[i];
      let uy = vy[i];
      let targetAng: number | null = null;
      let angRelax = relaxAngFly;
      let holdAngleWhenSlow = false;
      let wrapped = false;
      const g = Math.min(G - 1, Math.floor(i / gs));
      const cx = this.gx[g];
      const cy = this.gy[g];

      let leaving = false;
      if (i >= n) {
        this.leaveDelay[i] -= dt;
        leaving = this.leaveDelay[i] <= 0;
      }

      if (this.pending[i] >= 0 && !leaving) {
        this.pending[i] -= dt;
        if (this.pending[i] < 0) {
          this.launch(i, cx, cy);
          ux = vx[i];
          uy = vy[i];
        }
      }
      const inFormation = !leaving && !ambient && mode !== "name" && (formationAll || this.pending[i] >= 0);

      if (leaving) {
        // Fly away from the cursor and off-screen.
        let dx = x - mx;
        let dy = y - my;
        let d = Math.hypot(dx, dy);
        if (d < 1) {
          dx = Math.cos(this.seed[i]);
          dy = Math.sin(this.seed[i]);
          d = 1;
        }
        const sp = (1100 + this.maxSpd[i] * 0.6) * speed;
        const k = 1 - Math.exp(-dt * 3);
        ux += ((dx / d) * sp - ux) * k;
        uy += ((dy / d) * sp - uy) * k;
      } else if (this.free[i] > 0) {
        // Just launched: ballistic with drag.
        this.free[i] -= dt;
        const drag = Math.exp(-dt * 1.3);
        ux *= drag;
        uy *= drag;
        if (this.free[i] <= 0 && mode === "name") this.beginSwirl(i, true);
      } else if (mode === "rain" || mode === "snow" || mode === "meteor") {
        const sd = this.seed[i];
        let tvx: number;
        let tvy: number;
        let relax: number;
        if (mode === "rain") {
          tvx = this.wind * (0.6 + 0.6 * this.depth[i]) + Math.sin(t * 0.7 + sd) * 30;
          tvy = -this.fall[i] * sqSize * speed;
          relax = 2.2;
        } else if (mode === "snow") {
          tvx = this.wind * 0.5 + Math.sin(t * (0.5 + (sd % 1) * 0.8) + sd) * 55 * (0.5 + this.depth[i]);
          tvy = -(this.fall[i] * 0.16 + 15) * sqSize * speed;
          relax = 1.5;
        } else {
          const sp = this.meteorSpeed(i);
          tvx = -0.86 * sp;
          tvy = -0.51 * sp;
          relax = 1.5;
        }
        const k = 1 - Math.exp(-dt * relax);
        ux += (tvx - ux) * k;
        uy += (tvy - uy) * k;
        // Cursor parts the stream.
        const dx = x - mx;
        const dy = y - my;
        const d2 = dx * dx + dy * dy;
        const R = mode === "snow" ? 170 : 150;
        if (d2 < R * R && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = (1 - d / R) * (mode === "snow" ? 2600 : 5200) * dt;
          ux += (dx / d) * push;
          uy += (dy / d) * push;
        }
      } else if (mode === "fountain") {
        uy -= fountainG * dt;
        const drag = Math.exp(-dt * 0.25);
        ux *= drag;
        uy *= drag;
      } else if (mode === "tornado") {
        this.tu[i] += dt * 0.11 * speed * (0.6 + 0.8 * ((this.seed[i] * 3.1) % 1));
        if (this.tu[i] > 1) {
          this.tu[i] -= 1;
          wrapped = true;
        }
        const u = this.tu[i];
        const r = torR0 + (torR1 - torR0) * Math.pow(u, 1.6);
        this.tth[i] += dt * (2.0 + 4.5 / (1 + r / 60)) * speed;
        const th = this.tth[i];
        const sway = Math.sin(t * 0.7 + u * 3.0) * 40 * u;
        const tx = cx + r * Math.cos(th) + sway;
        const ty = cy - 60 + u * torH + r * 0.22 * Math.sin(th);
        if (wrapped) {
          x = tx;
          y = ty;
          ux = 0;
          uy = 0;
        } else {
          const k = 70;
          const damp = 2 * Math.sqrt(k) * 0.9;
          ux += ((tx - x) * k - ux * damp) * dt;
          uy += ((ty - y) * k - uy * damp) * dt;
        }
      } else if (mode === "gravity") {
        const dx = cx - x;
        const dy = cy - y;
        const r2 = dx * dx + dy * dy + 2500;
        const inv = (gravG / (r2 * Math.sqrt(r2))) * gravSign;
        ux += dx * inv * dt;
        uy += dy * inv * dt;
        const sp = Math.hypot(ux, uy);
        if (sp > 2600) {
          ux *= 2600 / sp;
          uy *= 2600 / sp;
        }
      } else if (mode === "name") {
        const si = i < n ? i : i % n;
        const ox = this.nmX[si];
        const oy = this.nmY[si];
        if (this.swT[i] >= 0) {
          // Swirling in: a path in polar coordinates around the name's centre. The angle
          // eases through one extra turn; the radius swells out to the whirlpool and
          // closes on the letter. Position is set directly, velocity follows from it.
          this.swT[i] += dt * speed;
          const u = Math.min(1, this.swT[i] / this.swD[i]);
          const e = u * u * u * (u * (u * 6 - 15) + 10);
          const r1 = Math.hypot(ox, oy);
          const turn = wrapAngle(Math.atan2(oy, ox) - this.swA0[i]) + (calm ? 0 : TAU);
          const a = this.swA0[i] + turn * e;
          const base = this.swR0[i] + (r1 - this.swR0[i]) * e;
          const swell = calm ? 0 : Math.sin(Math.PI * Math.pow(u, 0.6)) ** 2;
          const r = base + (this.swRo[i] - base) * swell;
          ux = (ncx + Math.cos(a) * r - x) / dt;
          uy = (ncy + Math.sin(a) * r - y) / dt;
          if (u >= 1) this.swT[i] = -1;
          // Fly nose-first, then turn to lie along the stroke as it lands.
          const land = Math.max(0, Math.min(1, (u - 0.8) / 0.2));
          if (land > 0) {
            const va = Math.atan2(uy, ux);
            targetAng = va + wrapAngle(this.nmA[si] - va) * land * land * (3 - 2 * land);
            angRelax = relaxAngForm;
          }
        } else {
          // Settled: spring to the letter, shimmer a little, part around the cursor.
          let tx = ncx + ox;
          let ty = ncy + oy;
          if (!calm) {
            const sd = this.seed[i];
            tx += Math.sin(t * 1.7 + sd * 7) * 1.2;
            ty += Math.cos(t * 1.3 + sd * 5) * 1.2;
          }
          if (hasPointer) {
            const dx = tx - mx;
            const dy = ty - my;
            const d2 = dx * dx + dy * dy;
            if (d2 < repelR * repelR && d2 > 0.01) {
              const d = Math.sqrt(d2);
              const f = (1 - d / repelR) ** 2 * 34;
              tx += (dx / d) * f;
              ty += (dy / d) * f;
            }
          }
          const k = this.stiff[i] * (0.6 + 0.4 * speed);
          const damp = 2 * Math.sqrt(k) * 0.85;
          ux += ((tx - x) * k - ux * damp) * dt;
          uy += ((ty - y) * k - uy * damp) * dt;
          const dist = Math.hypot(tx - x, ty - y);
          const w = Math.max(0, Math.min(1, 1 - (dist - 12) / 90));
          const velAng = Math.hypot(ux, uy) > 20 ? Math.atan2(uy, ux) : this.nmA[si];
          targetAng = velAng + wrapAngle(this.nmA[si] - velAng) * w;
          angRelax = relaxAngForm;
        }
      } else if (inFormation) {
        const si = i < n ? i : i % n;
        const phi = slots.spin[si] * ot + slots.osc[si] * Math.sin(ot * 2.2);
        const c = Math.cos(phi);
        const sn = Math.sin(phi);
        const sx = slots.x[si] * breath;
        const sy = slots.y[si] * breath;
        const tx = cx + c * sx - sn * sy;
        const ty = cy + sn * sx + c * sy;
        const a = slots.ang[si] + phi;
        const k = this.stiff[i] * (0.6 + 0.4 * speed);
        const damp = 2 * Math.sqrt(k) * 0.85;
        ux += ((tx - x) * k - ux * damp) * dt;
        uy += ((ty - y) * k - uy * damp) * dt;
        const dist = Math.hypot(tx - x, ty - y);
        const w = Math.max(0, Math.min(1, 1 - (dist - 12) / 90));
        const velAng = Math.hypot(ux, uy) > 20 ? Math.atan2(uy, ux) : a;
        targetAng = velAng + wrapAngle(a - velAng) * w;
        angRelax = relaxAngForm;
      } else if (mode === "linear") {
        // Straight-line flight to a slot near the (delayed) cursor; hold heading on arrival.
        const tx = cx + this.offU[i] * linR;
        const ty = cy + this.offV[i] * linR;
        const dx = tx - x;
        const dy = ty - y;
        const dist = Math.hypot(dx, dy) + 0.0001;
        const ds = Math.min(this.maxSpd[i] * 1.15 * sqSize * speed, dist * 5);
        const k = 1 - Math.exp(-dt * 9);
        ux += ((dx / dist) * ds - ux) * k;
        uy += ((dy / dist) * ds - uy) * k;
        holdAngleWhenSlow = true;
      } else if (mode === "snake") {
        // Body segment sg sits sg*spacing behind the head along the cursor's path,
        // pushed sideways by a wave that travels from head to tail.
        const sg = Math.floor(i / thick);
        const bodyS = sg * s.spacing;
        const env = Math.min(1, bodyS / waveEnvLen);
        const envS = env * env * (3 - 2 * env);
        const ph = waveK * bodyS - t * s.slither;
        const lat = s.wave * Math.sin(ph) * envS;
        const tX = this.stx[sg];
        const tY = this.sty[sg];
        const nX = -tY;
        const nY = tX;
        const side = thick > 1 ? this.offU[i] * L * 0.28 : 0;
        const tx = this.sgx[sg] + nX * (lat + side);
        const ty = this.sgy[sg] + nY * (lat + side);
        ux += ((tx - x) * snakeK - ux * snakeDamp) * dt;
        uy += ((ty - y) * snakeK - uy * snakeDamp) * dt;
        // Point along the wavy body toward the head.
        const dl = s.wave * envS * waveK * Math.cos(ph);
        targetAng = Math.atan2(tY - nY * dl, tX - nX * dl);
        angRelax = 1 - Math.exp(-dt * 18);
      } else {
        // Swarm: each sword chases its own point orbiting the cursor.
        const sd = this.seed[i];
        const a = this.phase[i] + ot * this.orbW[i];
        const r = this.orbR[i] * spread * (1 + 0.25 * Math.sin(ot * 0.8 + sd));
        const tx = cx + Math.cos(a) * r;
        const ty = cy + Math.sin(a) * r * 0.85;
        const dx = tx - x;
        const dy = ty - y;
        const dist = Math.hypot(dx, dy) + 0.0001;
        const ds = Math.min(this.maxSpd[i] * sqSize * speed, dist * 4.5);
        const k = 1 - Math.exp(-dt * this.steer[i]);
        ux += ((dx / dist) * ds - ux) * k;
        uy += ((dy / dist) * ds - uy) * k;
        const nx = Math.sin(y * 0.009 + t * 0.9 + sd) + 0.5 * Math.sin(x * 0.013 - t * 0.7 + sd * 2.1);
        const ny = Math.cos(x * 0.008 - t * 1.1 + sd * 1.3) + 0.5 * Math.cos(y * 0.011 + t * 0.6 + sd);
        ux += nx * 260 * dt;
        uy += ny * 260 * dt;
      }

      if (!wrapped) {
        x += ux * dt;
        y += uy * dt;
      }

      if (targetAng === null) {
        const sp = Math.hypot(ux, uy);
        const minSp = holdAngleWhenSlow ? 70 : 15;
        targetAng = sp > minSp ? Math.atan2(uy, ux) : ang[i];
      }
      ang[i] += wrapAngle(targetAng - ang[i]) * angRelax;

      px[i] = x;
      py[i] = y;
      vx[i] = ux;
      vy[i] = uy;
      if (wrapped) this.resetHistory(i);

      if (leaving) {
        if (x < -halfW - killMargin || x > halfW + killMargin || y < -halfH - killMargin || y > halfH + killMargin) {
          this.kill(i);
        }
        continue;
      }
      if (this.free[i] > 0) continue;

      // Recycling for the environmental modes.
      if (mode === "rain" || mode === "snow") {
        let teleported = false;
        if (y < -halfH - (mode === "rain" ? 80 : 40)) {
          px[i] = (Math.random() - 0.5) * (this.W + 200) - this.wind * 0.6;
          py[i] = halfH + 30 + Math.random() * (mode === "rain" ? 260 : 120);
          vx[i] = this.wind * 0.5;
          vy[i] = mode === "rain" ? -this.fall[i] * sqSize * speed : -40;
          ang[i] = Math.atan2(vy[i], vx[i]);
          teleported = true;
        } else if (x < -halfW - 120) {
          px[i] += this.W + 200;
          teleported = true;
        } else if (x > halfW + 120) {
          px[i] -= this.W + 200;
          teleported = true;
        }
        if (teleported) this.resetHistory(i);
      } else if (mode === "meteor") {
        if (x < -halfW - 150 || y < -halfH - 150) this.park(i, Math.pow(Math.random(), 2) * 2.5);
      } else if (mode === "fountain") {
        if (y < -halfH - 60 || x < -halfW - 200 || x > halfW + 200) this.park(i, Math.random() * 0.35);
      } else if (mode === "gravity") {
        const lim = Math.max(this.W, this.H) * 1.6;
        if (Math.abs(x - mx) > lim || Math.abs(y - my) > lim) {
          const a = Math.random() * TAU;
          const r = 120 + Math.random() * Math.min(this.W, this.H) * 0.35;
          px[i] = mx + Math.cos(a) * r;
          py[i] = my + Math.sin(a) * r;
          this.setOrbitalVelocity(i);
          this.resetHistory(i);
        }
      }
    }

    // Shrink the simulated range once trailing swords have left the screen.
    while (this.simCount > n && !this.alive[this.simCount - 1]) this.simCount--;

    // Record trail history (tail positions) into the newest slot of the history texture.
    this.head = (this.head + 1) % MAX_TRAIL;
    const h = this.head;
    const hist = this.histTex.image.data as Float32Array;
    const base = h * ROWS * TRAIL_TEX_W * 4;
    const { trailAge, fresh } = this;
    for (let i = 0; i < this.simCount; i++) {
      const o = base + i * 4;
      if (!this.alive[i] || this.wait[i] > 0) {
        // Parked or dead: no trail until it comes back.
        hist[o] = px[i];
        hist[o + 1] = py[i];
        hist[o + 2] = 0;
        trailAge[i] = 0;
        fresh[i] = 0;
        continue;
      }
      const back = this.backOffset(i);
      hist[o] = px[i] - Math.cos(ang[i]) * back;
      hist[o + 1] = py[i] - Math.sin(ang[i]) * back;
      if (fresh[i]) {
        trailAge[i] = 0;
        fresh[i] = 0;
      } else if (trailAge[i] < 255) {
        trailAge[i]++;
      }
      hist[o + 2] = trailAge[i];
    }
    // Upload only this slot: one range per texture row actually in use.
    const rows = Math.ceil(Math.max(1, this.simCount) / TRAIL_TEX_W);
    for (let r = 0; r < rows; r++) this.histTex.addUpdateRange(base + r * TRAIL_TEX_W * 4, TRAIL_TEX_W * 4);
    this.histTex.needsUpdate = true;
  }

  private writeBuffers() {
    const { count: n, trail: T, size } = this.settings;
    const sim = this.simCount;

    // Keep the scene from blowing out to white at high counts.
    const gain = Math.max(0.3, Math.min(1.1, Math.pow(500 / n, 0.4)));
    this.swordMat.uniforms.uGain.value = gain * 0.8;
    this.trailMat.uniforms.uGain.value = (gain * 0.32 * 14) / Math.max(T, 6);
    this.swordMat.uniforms.uLen.value = BASE_LEN * size;
    this.trailMat.uniforms.uLen.value = BASE_LEN * size;
    this.swordMat.uniforms.uTime.value = this.motionT;
    const bu = this.bgMat.uniforms;
    bu.uTime.value = this.bgT;
    bu.uKind.value = BACKGROUND_INDEX[this.settings.background] ?? 0;
    bu.uLevel.value = this.settings.bgLevel;

    const st = this.aState.array as Float32Array;
    for (let i = 0; i < sim; i++) {
      st[i * 4] = this.px[i];
      st[i * 4 + 1] = this.py[i];
      st[i * 4 + 2] = Math.cos(this.ang[i]);
      st[i * 4 + 3] = Math.sin(this.ang[i]);
    }
    this.aState.clearUpdateRanges();
    this.aState.addUpdateRange(0, sim * 4);
    this.aState.needsUpdate = true;
    this.swordGeo.instanceCount = sim;

    if (T < 2) {
      this.trailGeo.instanceCount = 0;
      return;
    }
    // Trail segments are rebuilt on the GPU from the history texture.
    const tu = this.trailMat.uniforms;
    tu.uSegs.value = T - 1;
    tu.uHead.value = this.head;
    this.trailGeo.instanceCount = sim * (T - 1);
  }
}
