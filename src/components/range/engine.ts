import * as THREE from "three";
import gsap from "gsap";
import { buildWorld, BENCH, FAR } from "./world";
import { createTargets, type Target, type Zone } from "./targets";
import { loadCloud, gunPoints, solidRifle, landmarks as findLandmarks, magPoints, type Landmarks } from "./gun";
import { buildOptic, glass, lens, type Hardware, type OpticModel } from "./optics";
import { createAudio } from "./audio";
import { createBattle, EYE_CROUCH, EYE_STAND, HEAL_BODY, HEAL_HEAD, PLAYER_HP, WAR_HP, PLAYER_X, PLAYER_Z_MIN, PLAYER_Z_MAX, type BattleSetup, type Enemy, type Fight } from "./battle";
import type { Mount, News, Report } from "./battle";
import { createWar, ARENA_X, youSpot } from "./war";
import { floorAt, pushOut, sideZ, HALF_Z, MID_Z } from "./cover";
import { SOUNDS, modeById, opticById, weaponById, type AmmoId, type ModeId, type OpticId, type RoundSecs, type WeaponId } from "./weapons";

export type Phase = "loading" | "armory" | "countdown" | "live" | "paused" | "over";
export type Hud = {
  ammo: number; mag: number; score: number; streak: number; mult: number; reloading: boolean; aim: boolean; /** a mounted gun: none by you, one within reach, or you are on it; and its heat 0 to 100 */ gun: "none" | "near" | "on"; heat: number; /** team battle: grenades in hand */ grenades: number;
  /** seconds left in a timed round; the stopwatch in a clear round */
  time: number;
  /** plates hit, of them the head plates, plates stood up so far, and plates still standing */
  hits: number; heads: number; shown: number; left: number;
  /** rounds fired so far this round (kept across reloads) */
  shots: number;
  infinite: boolean;
  /** battleground: your health, a counter that ticks up each time you are hit and the bearing of that hit (rad, 0 ahead, + right), foes still to drop, foes dropped */
  battle: boolean; hp: number; hurt: number; hurtDir: number; foes: number; kills: number; /** foes you dropped yourself: rounds, the mounted gun, grenades */ mine: number;
  /** battleground: crouched (behind cover, out of sight of the far rifles) */
  crouch: boolean; /** a team battle you command: you can join and leave it */ commander: boolean;
  /** team battle: your side still standing besides you (-1 when it is not one), and whether you have fallen and are watching */
  mates: number; spec: boolean;
  /** watching a team battle: 1, or 2 for double speed */
  speed: 1 | 2;
};
export type Hit = { id: number; points: number; head: boolean; dist: number; mult: number; /** battleground: health won back for the foe */ heal?: number };
export type Result = {
  score: number; shots: number; hits: number; heads: number; accuracy: number; headRate: number;
  bestStreak: number; longest: number; shown: number; best: number; isBest: boolean;
  /** the fun round: how long it took (s); `best` is then the best time */
  clear: boolean; time: number;
  /** a battleground round: won or lost, foes dropped of the total, health left, rounds that hit you */
  battle?: { won: boolean; kills: number; /** foes you dropped yourself */ mine: number; total: number; hp: number; taken: number; /** a team battle: your side left, its size, whether you fell, and the numbers */ war?: { left: number; of: number; fell: boolean; report?: Report } };
};
export type Events = {
  /** a team battle: something worth telling happened */
  news: (n: News) => void;
  phase: (p: Phase) => void;
  load: (p: number) => void;
  hud: (h: Hud) => void;
  hit: (h: Hit) => void;
  count: (n: number | null) => void;
  result: (r: Result) => void;
  best: (n: number) => void;
  muted: (m: boolean) => void;
  error: (msg: string | null) => void;
};
export type Game = "range" | "battle";
export type Setup = { weapon: WeaponId; optic: OpticId; secs: RoundSecs; mode: ModeId; ammo: AmmoId; game: Game; battle: BattleSetup };

const HIP_FOV = 60;
const VM_FOV = 50;
const IRON_FOV = 34;
const POINTS = 26000;
const SENS = 0.0021;
/** a phone: fewer points, and a thumb turns the view by the pixel */
const POINTS_PHONE = 15000;
// ×1 on the sensitivity slider (the player sets 0.3–3×): half the screen's width turns ≈ 100°
const TOUCH_SENS = 0.0045;
const D2R = THREE.MathUtils.DEG2RAD;
const mult = (streak: number) => (streak >= 10 ? 4 : streak >= 6 ? 3 : streak >= 3 ? 2 : 1);
const isClear = (s: Setup) => s.game === "range" && s.secs < 0;
const isInfinite = (s: Setup) => s.ammo === "infinite";
// the best score (timed rounds) or the best time (clear); infinite ammo keeps its own; a battleground round keeps its own by size and aim
const bestKey = (s: Setup) => s.game === "battle"
  ? `range:battle:${s.weapon}:${s.battle.total}:${s.battle.alive}:${s.battle.aim}${s.battle.war ? `:squads${s.battle.watch ? ":cmd" : ""}` : ""}${isInfinite(s) ? ":inf" : ""}`
  : `range:${isClear(s) ? "time" : "best"}:${s.weapon}:${isClear(s) ? "" : s.secs + ":"}${s.mode}${isInfinite(s) ? ":inf" : ""}`;
const readBest = (s: Setup) => {
  try {
    // bests from before the modes count as medium
    const v = localStorage.getItem(bestKey(s)) ?? (s.mode === "medium" ? localStorage.getItem(`range:best:${s.weapon}:${s.secs}`) : null);
    return Number(v) || 0;
  } catch { return 0; }
};
const cl = (x: number) => Math.min(1, Math.max(0, x));
const ez = (x: number) => { x = cl(x); return x * x * (3 - 2 * x); };
const eOut = (x: number) => 1 - Math.pow(1 - cl(x), 3);
const eInOut = (x: number) => { x = cl(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

/**
 * The firing range. One renderer draws two scenes: the range from the shooter's eye, then the rifle
 * in the shooter's hands on top (its own camera, so it never clips into the bench). A scope's lens
 * shows a third view: the range again through a narrow camera, drawn into a texture first. The mouse
 * is locked while a round runs: it turns the view; left fires (held: full auto), right brings up the
 * sight (click to toggle, hold to aim), R reloads, Esc pauses.
 * On a touch screen (`touch`) there is no mouse to lock: a thumb drags the view and on-screen buttons
 * fire, aim, reload and pause (see `touchLook`, `trigger`…); the scene is lighter.
 */
/** a jump's push off and the pull back down (m/s, m/s²): about 0.9 m, enough to clear a low wall */
const JUMP = 5, FALL = 13.5;
/** grenades carried, and how long till another (s) */
const NADES = 4, NADE_BACK = 12;
/** your mounted gun: seconds between rounds, its cone (radians), and the heat each round adds (1: seized) */
const MG_EVERY = 0.07, MG_SPREAD = 0.009, MG_HEAT = 0.011;
/** as high as the commander may fly (m) */
const SKY = 150;

export function createRange(canvas: HTMLCanvasElement, hudEl: HTMLElement, ev: Events, touch = false) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.25 : 1.75));
  renderer.autoClear = false;

  const world = buildWorld(touch);
  const BG = world.scene.background as THREE.Color;
  const cam = new THREE.PerspectiveCamera(HIP_FOV, 1, 0.05, 400);
  cam.rotation.order = "YXZ"; // turn about the vertical first, then tilt: the view can go all the way round
  cam.position.set(0, 1.6, 0);
  cam.rotation.order = "YXZ";
  const targets = createTargets(world.scene, touch);
  const solo = createBattle(world.scene, touch, targets.burst, targets.burstSeg);
  const war = createWar(world.scene, touch, targets.burst, targets.burstSeg);
  /** the fight in progress: the 1-vs-N battleground or the team battle */
  let battle: Fight = solo;
  const audio = createAudio();

  // the view through a scope: drawn into a texture the lens shows. Rendered as display colours, as
  // the screen is (three renders targets in linear light unless they count as XR targets)
  const rt = new THREE.WebGLRenderTarget(512, 512, { samples: touch ? 0 : 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  rt.texture.internalFormat = "RGBA8";
  (rt as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  const rtCam = new THREE.PerspectiveCamera(10, 1, 0.05, 400);
  rtCam.rotation.order = "YXZ";
  // the clear colour is taken as linear when drawing into a target: give it the display value
  const BG_RT = new THREE.Color().setRGB(14 / 255, 14 / 255, 12 / 255, THREE.LinearSRGBColorSpace);
  let rtSize = 512;

  // the rifle in hand: its own scene and camera
  const vm = new THREE.Scene();
  const vmCam = new THREE.PerspectiveCamera(VM_FOV, 1, 0.01, 10);
  const rig = new THREE.Group();
  vm.add(rig);
  // light for the real rifle (the points glow on their own)
  vm.add(new THREE.HemisphereLight(0xffffff, 0x3a3631, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(0.6, 1, 0.8); vm.add(sun);
  let solid: ReturnType<typeof solidRifle> | null = null;
  /** the scope that is part of the rifle model (M24): where its line of sight and eyepiece are */
  let ownScope: { cx: number; axis: number; rear: number; r: number } | null = null;
  /** the rifle is drawn as its real model; its point cloud only serves to find the landmarks */
  const showView = () => { if (gun) gun.points.visible = false; };
  let gun: ReturnType<typeof gunPoints> | null = null;
  let lm: Landmarks | null = null;
  let top = { muzzleZ: -0.47, boreY: 0.05, topY: 0.08, frontY: 0.06, eyeY: 0.09 };

  // the sights: built per rifle when first chosen, kept
  type Sight = { model: OpticModel; lens?: ReturnType<typeof lens>; glass?: ReturnType<typeof glass> };
  const sights = new Map<string, Sight>();
  let sight: Sight | null = null;

  // the old magazine, once it leaves the rifle: falls in the range, breaks on the bench
  let drop: ReturnType<typeof magPoints> | null = null;
  const fall = { on: false, t: 0, hit: false, s: 0, c0: new THREE.Vector3(), v0: new THREE.Vector3(), axis: new THREE.Vector3(), w: 0, m0: new THREE.Matrix4() };

  // muzzle flash: a soft orange star at the muzzle, shown for a few milliseconds per shot
  const flashTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,220,180,1)"); g.addColorStop(0.25, "rgba(255,120,30,0.8)"); g.addColorStop(1, "rgba(255,77,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthTest: false, transparent: true }));
  flash.visible = false;
  rig.add(flash);

  // tracers: a lit round flies from the muzzle to where it lands (the hit itself is still instant), trailing a
  // streak that is white-hot at the head and fades to nothing behind it. A thin open cylinder, stretched along the path.
  const TRACER_SPEED = 650, TRACER_TAIL = 6; // m/s as drawn · m of streak behind the head
  const yAxis = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3(), whiteC = new THREE.Color(1, 1, 1);
  // a soft round glow, tinted per use: the tracer's hot head and the spark where a round lands
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.22, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glowMat = () => new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, fog: false });
  const tracerGeo = (() => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.fill(p.getY(i) > 0 ? 2.2 : 0, i * 3, i * 3 + 3); // head bright, tail black (adds nothing)
    return g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  })();
  const tracers = Array.from({ length: 12 }, () => {
    const m = new THREE.MeshBasicMaterial({ color: 0xff7a33, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const l = new THREE.Mesh(tracerGeo, m);
    l.frustumCulled = false; l.visible = false;
    world.scene.add(l);
    // the round itself: a glowing bead at the head of the streak
    const h = new THREE.Sprite(glowMat());
    h.visible = false; h.renderOrder = 5;
    world.scene.add(h);
    return { l, m, h, g: tracerGeo, o: new THREE.Vector3(), d: new THREE.Vector3(), len: 0, t: 0, on: false };
  });
  let tracerNext = 0;

  // light where a round lands: a short flash that swells and dies, a white core inside a coloured halo
  const glows = Array.from({ length: 32 }, () => {
    const m = glowMat(), s = new THREE.Sprite(m);
    s.visible = false; s.renderOrder = 5;
    world.scene.add(s);
    return { s, m, t: 0, life: 0.1, size: 1, peak: 1, on: false };
  });
  let glowNext = 0;
  function glow(at: THREE.Vector3, color: number, size: number, life: number, peak = 1) {
    const g = glows[glowNext];
    glowNext = (glowNext + 1) % glows.length;
    g.s.position.copy(at); g.m.color.setHex(color);
    g.size = size; g.life = life; g.peak = peak; g.t = 0; g.on = true;
    g.m.opacity = peak; g.s.scale.setScalar(size); g.s.visible = true;
  }

  // the barrel's heat: each round warms it, it cools only once firing stops. Past ~0.15 the steel near the muzzle
  // glows (the shader reads `heatU`), and the hotter it is the more smoke every round and the barrel itself give off.
  const heatU = { uHeat: { value: 0 }, uHeatZone: { value: new THREE.Vector2() } };
  let heat = 0, wispIn = 0;
  const HEAT_PER_SHOT = 0.007, HEAT_COOL = 0.05; // per round · per second, once firing has stopped for a moment

  // smoke: soft grey puffs in the world (so they hang where the rifle was and drift as the shooter turns)
  const smokeTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    // a few overlapping blobs read as a puff, not a disc
    for (const [bx, by, br, a] of [[64, 64, 60, 0.5], [46, 58, 36, 0.4], [82, 52, 34, 0.4], [60, 84, 34, 0.35], [84, 80, 28, 0.3]] as const) {
      const g = x.createRadialGradient(bx, by, 0, bx, by, br);
      g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const smoke = Array.from({ length: 90 }, () => {
    const m = new THREE.SpriteMaterial({ map: smokeTex, color: 0xb4b2ac, transparent: true, depthWrite: false, fog: false, opacity: 0 });
    const s = new THREE.Sprite(m);
    s.visible = false;
    world.scene.add(s);
    return { s, m, v: new THREE.Vector3(), t: 0, life: 2, size: 0.3, peak: 0.2, spin: 0, on: false };
  });
  let smokeNext = 0;
  /** one puff at `at`, thrown along `fwd`: `weight` 0…1 is how dense (hot) it is */
  function puffSmoke(at: THREE.Vector3, fwd: THREE.Vector3, weight: number, speed: number) {
    const p = smoke[smokeNext];
    smokeNext = (smokeNext + 1) % smoke.length;
    p.s.position.copy(at);
    p.v.copy(fwd).multiplyScalar(speed * (0.6 + Math.random() * 0.8));
    p.v.x += (Math.random() - 0.5) * 0.5; p.v.y += 0.25 + Math.random() * 0.35; p.v.z += (Math.random() - 0.5) * 0.5;
    p.t = 0; p.life = 1.4 + Math.random() * 1.0 + weight * 0.8;
    p.size = 0.14 + Math.random() * 0.1;
    p.peak = (0.06 + weight * 0.13) * (adsT > 0.5 ? 0.5 : 1); // thinner when looking down the sights
    p.spin = (Math.random() - 0.5) * 0.9;
    p.s.material.rotation = Math.random() * Math.PI * 2;
    p.m.opacity = 0; p.s.scale.setScalar(p.size); p.s.visible = true; p.on = true;
  }

  // the light of a shot on the rifle in hand: a point light at the muzzle, a few frames per round
  const muzzleLight = new THREE.PointLight(0xffa860, 0, 2.5, 2);
  rig.add(muzzleLight);

  // ───── state ─────
  let phase: Phase = "loading";
  let setup: Setup = { weapon: "ak74", optic: "iron", secs: 60, mode: "medium", ammo: "limited", game: "range", battle: { total: 50, alive: 12, aim: "veteran" } };
  let weapon = weaponById(setup.weapon);
  let now = 0;
  let w = 1, h = 1;
  const view = { yaw: 0, pitch: 0 };
  const recoil = { p: 0, y: 0 };
  const sway = { x: 0, y: 0 };
  const stance = { v: 0 }; // 0 armory display → 1 in hand
  // a spring the rifle settles on after it comes up, a magazine seats, the bolt slams home
  const spr = { x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0 };
  const nudge = (x: number, y: number, r: number) => { spr.vx += x; spr.vy += y; spr.vr += r; };
  // the rifle on display: drag turns it any way (360°), it carries on a little when let go,
  // and after a while untouched it turns back to its place
  let dragging = false, dragId = -1, lastX = 0, lastY = 0, idleT = 99, still = 1;
  const turn = new THREE.Quaternion(), pend = { x: 0, y: 0 }, spin = { x: 0, y: 0 };
  const qT = new THREE.Quaternion(), qI = new THREE.Quaternion(), qA = new THREE.Quaternion(), qH = new THREE.Quaternion(), eT = new THREE.Euler();
  const X_AXIS = new THREE.Vector3(1, 0, 0), Y_AXIS = new THREE.Vector3(0, 1, 0);
  const turnBy = (yaw: number, pitch: number) => {
    turn.premultiply(qT.setFromAxisAngle(Y_AXIS, yaw)).premultiply(qT.setFromAxisAngle(X_AXIS, pitch)).normalize();
  };
  let locked = false, wantLock = false;
  let firing = false, aimOn = false, aimDownAt = 0, adsT = 0, wasAiming = false;
  let burst = 0, nextShot = 0, lastShot = -1, kick = 0;
  let ammo = weapon.mag, reloading = false, reloadT = 0, reloadEmpty = false, roundsOut = 1;
  const cues = new Set<string>();
  const rl = { tilt: 0, bolt: 0, dip: 0 };
  let played = 0; // seconds into the round (free play has no clock to run down)
  let timeLeft = 0, countLeft = 0, lastCount = 4, spawnIn = 0, timeEmit = 0;
  let pausedFrom: Phase = "live";
  let score = 0, streak = 0;
  const stats = { shots: 0, hits: 0, heads: 0, kills: 0, bestStreak: 0, longest: 0, shown: 0 };
  let hitId = 0;
  let endAt = -1; // the fun round: when the result comes up, once the last plate is down

  // battleground: your health, and the last hit on you (a counter and its bearing, for the screen's flash)
  let hp = PLAYER_HP, hurtN = 0, hurtDir = 0, lastFoeSnd = -1;
  const inBattle = () => setup.game === "battle";
  const maxHp = () => (setup.game === "battle" && setup.battle.war ? WAR_HP : PLAYER_HP);
  const inWar = () => setup.game === "battle" && !!setup.battle.war;
  /** a team battle: you are out of the fight (fallen, or commanding) and fly about watching; `fell` if you were dropped */
  let dead = false, fell = false;
  /** watching, the fight can run at double speed */
  let speed: 1 | 2 = 1;
  const toggleSpeed = () => {
    if (!inWar() || !dead || phase !== "live") return;
    speed = speed === 1 ? 2 : 1;
    battle.warp?.(speed);
    hud();
  };
  /** in a battle, the rifle in your hands: yours, or a sniper's M24 when you take a sniper's place */
  const arm = (id: WeaponId) => {
    if (weapon.id === id) return;
    weapon = weaponById(id);
    ammo = weapon.mag; reloading = false; reloadT = 0; reloadEmpty = false; roundsOut = 1;
    void load(true);
  };
  /** at any time: step out and command, or take a living soldier's place and fight (after a fall too) */
  const join = () => {
    if (!inWar() || phase !== "live" || endAt >= 0) return;
    if (dead) {
      const place = war.take?.(cam.position);
      if (!place) return;
      speed = 1; battle.warp?.(1);
      arm(place.sniper ? "m24" : setup.weapon);
      // a fresh body, a full magazine (arm() does nothing when the rifle is the same one)
      ammo = weapon.mag; reloading = false; reloadT = 0; reloadEmpty = false; roundsOut = 1;
      if (gun) resetRifle();
      jy = jv = 0; grenades = NADES; dead = false; fell = false; hp = place.hp; px = place.x; pz = place.z; gy = place.y; py = gy + EYE_STAND;
      view.pitch = 0;
    } else {
      leaveGun();
      war.leave?.(px, pz, hp, gy);
      dead = true; py = 30; view.pitch = -0.5;
      if (reloading) resetRifle();
    }
    firing = false; aimOn = false; burst = 0; vx = 0; vz = 0; crouchTog = false; stopMoving();
    hud();
  };
  /** your standing orders in a team battle */
  const fv = new THREE.Vector3(), rv = new THREE.Vector3();
  let mapCtx: CanvasRenderingContext2D | null = null, mapIn = 0;
  let gy = 0; // the height underfoot (the headquarters has stairs)
  // a jump: how far off the ground, and how fast (m, m/s)
  let jy = 0, jv = 0, rise = false; // (commanding: Space held climbs)
  const jump = () => { if (inBattle() && !dead && !mount && phase === "live" && jy === 0) { jv = JUMP; crouchTog = false; syncCrouch(); hud(); } };
  // grenades: how many in hand, and the time to the next one; and the shake of a blast
  let grenades = NADES, nadeIn = NADE_BACK, throwIn = 0, shake = 0, lastBoom = -1;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // a machine gun on a balcony: the one within reach, the one you are on, its heat and whether it has seized
  let gunBy: Mount | null = null, mount: Mount | null = null, mgHeat = 0, mgJam = false, mgNext = 0;
  const leaveGun = () => {
    if (!mount) return;
    war.man?.(null);
    mount = null; firing = false;
  };
  const toggleGun = () => {
    if (!inWar() || dead || phase !== "live" || endAt >= 0) return;
    if (mount) leaveGun();
    else if (gunBy) {
      if (reloading) resetRifle();
      mount = gunBy; war.man?.(mount);
      firing = false; aimOn = false; burst = 0; vx = vz = jy = jv = 0; crouchTog = false; stopMoving();
      view.yaw = mount.rest + Math.PI; view.pitch = -0.12;
      audio.boltBack(); audio.boltHome();
    }
    hud();
  };
  /** one round from the mounted gun: along your eye, nearly true, and it never runs dry (it overheats instead) */
  function mgShot() {
    stats.shots++;
    const r = Math.sqrt(Math.random()) * MG_SPREAD, a = Math.random() * Math.PI * 2;
    dir.set(Math.cos(a) * r, Math.sin(a) * r, -1).normalize().applyQuaternion(cam.quaternion);
    ray.set(cam.position, dir);
    ray.far = 400;
    const hits = ray.intersectObjects([...battle.live(), world.floor, world.berm], false);
    const wall = battle.blockRay(cam.position, dir, hits[0] ? hits[0].distance : 400);
    const first = wall === null ? hits[0] : undefined;
    to.copy(first ? first.point : from.copy(cam.position).addScaledVector(dir, wall ?? 200));
    if (first?.object.userData.enemy) strike(first.object.userData.enemy as Enemy, first.object.userData.zone as Zone, first.point);
    else { if (first) targets.puff(first.point, now); streak = 0; }
    if (first || wall !== null) glow(to, 0xff8a2a, 0.4 + cam.position.distanceTo(to) * 0.02, 0.1, 0.7);
    cam.getWorldDirection(from);
    from.multiplyScalar(2).add(cam.position);
    from.y -= 0.34;
    glow(from, 0xffb060, 0.5 + Math.random() * 0.3, 0.05, 0.9);
    const tr = tracers[tracerNext];
    tracerNext = (tracerNext + 1) % tracers.length;
    dir.copy(to).sub(from);
    const len = dir.length();
    if (len > 1) {
      dir.divideScalar(len);
      tr.o.copy(from); tr.d.copy(dir); tr.len = len; tr.t = 0; tr.on = true;
      tr.m.color.setHex(0xff8a2a);
      tr.h.material.color.setHex(0xff8a2a).lerp(whiteC, 0.55);
      tr.l.quaternion.setFromUnitVectors(yAxis, dir);
      tr.l.position.copy(from); tr.l.scale.setScalar(0.0001);
      tr.l.visible = true;
    }
    audio.shot();
    battle.alert?.(cam.position);
    recoil.p += 0.0022; recoil.y += (Math.random() - 0.5) * 0.006;
    mgHeat = Math.min(1, mgHeat + MG_HEAT);
    if (mgHeat >= 1) { mgJam = true; audio.dry(); ev.news({ text: "Gun overheated", tone: "them" }); }
    hud();
  }
  const throwNade = () => {
    if (!inWar() || dead || phase !== "live" || endAt >= 0 || grenades < 1 || now < throwIn) return;
    grenades--; throwIn = now + 0.7;
    war.lob?.(cam.position, cam.getWorldDirection(fv));
    audio.toss();
    nudge(-0.05, -0.06, 0.4);
    hud();
  };
  let px = 0, py = EYE_STAND, vx = 0, crouch = false, crouchTog = false, crouchHold = false, keyL = false, keyR = false, keyF = false, keyB = false, padDir = 0, padZ = 0, pz = 0, vz = 0;
  const syncCrouch = () => { crouch = crouchTog || crouchHold; };
  const stopMoving = () => { rise = false; keyL = keyR = keyF = keyB = false; padDir = padZ = 0; crouchHold = false; syncCrouch(); };
  /** the bench is a firing bench on the range and a wall in the battleground */
  const showBench = (on: boolean) => { for (const o of world.bench) o.visible = on; };
  /** the range's overhead baffles, booth, distance marks and the plates' stands: a team battle is an empty arena */
  const showFurniture = (on: boolean, baffles = on) => { for (const o of world.furniture) o.visible = on; world.baffles.visible = baffles; targets.show(on); };

  const setPhase = (p: Phase) => { phase = p; ev.phase(p); };
  const hud = () => ev.hud({
    ammo, mag: weapon.mag, score, streak, mult: mult(streak), reloading, aim: aimOn, grenades,
    gun: mount ? "on" : gunBy ? "near" : "none", heat: Math.round(mgHeat * 100),
    time: isClear(setup) || inBattle() ? played : timeLeft,
    hits: stats.hits, heads: stats.heads, shown: stats.shown, left: targets.up(), shots: stats.shots,
    infinite: isInfinite(setup),
    battle: inBattle(), hp: Math.ceil(hp), hurt: hurtN, hurtDir, foes: battle.left(), kills: battle.kills(), mine: stats.kills, crouch, mates: inWar() ? battle.mates() : -1, speed, spec: dead, commander: inWar() && !fell,
  });
  const optic = () => opticById(setup.optic);

  // ───── the rifle ─────
  let loadId = 0;
  /** a cold barrel, no smoke hanging in the air */
  function coolDown() {
    heat = 0; heatU.uHeat.value = 0; wispIn = 0;
    for (const p of smoke) { p.on = false; p.s.visible = false; }
  }
  /** `live`: a rifle changed in the middle of a battle (no loading screen, no armory) */
  async function load(live = false) {
    const model = weapon.model;
    let shown = 0; // the bar only moves forward
    const mine = ++loadId; // a quicker pick of another rifle makes this load stale
    // the old rifle goes at once (and its heat with it): only the loader shows until the new one is in
    clearRifle();
    coolDown();
    if (!live) { ev.load(0); setPhase("loading"); }
    try {
      audio.use({ ...SOUNDS, ...weapon.sounds }, weapon.voice);
      const cloud = await loadCloud(model, touch ? POINTS_PHONE : POINTS, weapon.length, (p) => { if (!live && mine === loadId && p > shown) { shown = p; ev.load(p); } }, weapon.magBox, weapon.scope ? new RegExp(weapon.scope.meshes) : undefined);
      if (disposed || mine !== loadId) return;
      clearRifle();
      lm = findLandmarks(cloud, weapon.rearSight);
      gun = gunPoints(cloud);
      top = { muzzleZ: cloud.muzzleZ, boreY: cloud.boreY, topY: cloud.topY, frontY: cloud.boreY + 0.012, eyeY: cloud.topY };
      {
        // for a gun with no sights of its own: the bead (the top of the barrel at the muzzle), and the height the eye
        // must keep to clear whatever rises between it and the muzzle (a stock's comb, a hammer)
        const eyeZ0 = 0.04, eyeZ1 = eyeZ0 + 0.3;
        let fy = -Infinity, ey = -Infinity;
        for (let i = 0; i < cloud.n; i++) {
          if (Math.abs(cloud.pos[i * 3] - lm.cx) > 0.014) continue;
          const y = cloud.pos[i * 3 + 1], z = cloud.pos[i * 3 + 2];
          if (z < cloud.muzzleZ + 0.08 && y > fy) fy = y;
          if (z > eyeZ0 && z < eyeZ1 && y > ey) ey = y;
        }
        if (Number.isFinite(fy)) top.frontY = fy + 0.002;
        if (Number.isFinite(ey)) top.eyeY = Math.max(top.topY, ey) + 0.012;
      }
      gun.u.uPivot.value.copy(lm.pivot);
      flash.position.set(lm.cx, cloud.boreY, cloud.muzzleZ - 0.05);
      rig.add(gun.points);
      ownScope = cloud.scope ?? null;
      heatU.uHeatZone.value.set(cloud.muzzleZ, cloud.boreY);
      solid = solidRifle(cloud.solid, gun.u, heatU);
      rig.add(solid.group);
      showView();
      drop = magPoints(cloud, lm);
      world.scene.add(drop.points);
      fitSight();
      resize();
      gsap.to(gun.u.uAssemble, { value: 1, duration: 2.6, ease: "power2.out" });
      if (sight) gsap.fromTo(sight.model.body.u.uAssemble, { value: 0 }, { value: 1, duration: 2.6, ease: "power2.out" });
      if (!live) { ev.load(1); setPhase("armory"); }
    } catch {
      if (mine !== loadId) return;
      ev.error("The rifle could not be loaded. Reload the page to try again.");
    }
  }

  /** a new rifle: the old one's points, sights and magazine go */
  function clearRifle() {
    if (gun) { gsap.killTweensOf(gun.u.uAssemble); rig.remove(gun.points); gun.dispose(); gun = null; }
    if (solid) { rig.remove(solid.group); solid.dispose(); solid = null; }
    lm = null; ownScope = null; // nothing in hand until the next one is built
    for (const s of sights.values()) disposeSight(s);
    sights.clear();
    sight = null;
    if (drop) { world.scene.remove(drop.points); drop.dispose(); drop = null; }
  }
  function disposeSight(s: Sight) {
    gsap.killTweensOf(s.model.body.u.uAssemble);
    rig.remove(s.model.body.group); s.model.body.dispose();
    if (s.lens) { rig.remove(s.lens.mesh); s.lens.dispose(); }
    if (s.glass) { rig.remove(s.glass.mesh); s.glass.dispose(); }
  }

  /** put the chosen sight on the rifle (building it the first time), and work out where the eye goes */
  function fitSight() {
    if (!lm || !gun) return;
    if (sight) {
      rig.remove(sight.model.body.group);
      if (sight.lens) rig.remove(sight.lens.mesh);
      if (sight.glass) rig.remove(sight.glass.mesh);
      sight = null;
    }
    const id = setup.optic;
    let s = sights.get(ownScope ? "own" : id) ?? null;
    if (!s && ownScope) {
      // the rifle's own scope: its eyepiece carries the lens; the eye sits far enough behind it that the lens fills most of the view
      const r = ownScope.r * 0.74;
      const eye = r / (0.8 * Math.tan((VM_FOV * D2R) / 2));
      const hw: Hardware = { group: new THREE.Group(), u: { uAssemble: { value: 1 } }, set() {}, dispose() {} };
      const model: OpticModel = { id: "iron", body: hw, axis: ownScope.axis, cx: ownScope.cx, rear: ownScope.rear + 0.004, eye, lens: { z: ownScope.rear + 0.004, r } };
      const ln = lens("rifle", r);
      s = { model, lens: ln };
      ln.mesh.position.set(model.cx, model.axis, model.lens!.z);
      ln.u.tView.value = rt.texture;
      sights.set("own", s);
    } else if (!s) {
      const model = buildOptic(id, lm);
      if (model) {
        s = { model };
        if (model.lens) {
          s.lens = lens(id === "pso" ? "pso" : "kashtan", model.lens.r);
          s.lens.mesh.position.set(model.cx, model.axis, model.lens.z);
          s.lens.u.tView.value = rt.texture;
        }
        if (model.glass) {
          s.glass = glass(model.glass.w, model.glass.h);
          s.glass.mesh.position.set(model.cx, model.axis, model.glass.z);
        }
        sights.set(id, s);
        model.body.u.uAssemble.value = gun.u.uAssemble.value >= 1 ? 0 : gun.u.uAssemble.value;
        gsap.to(model.body.u.uAssemble, { value: 1, duration: 1.4, ease: "power2.out" });
      }
    }
    sight = s;
    if (s) {
      rig.add(s.model.body.group);
      if (s.lens) rig.add(s.lens.mesh);
      if (s.glass) rig.add(s.glass.mesh);
    }
    aimPose();
    resize();
  }

  // rifle poses in the hand camera's space
  const POSE = {
    armory: { p: new THREE.Vector3(0.06, -0.02, -1.55), r: new THREE.Euler(0.08, -Math.PI / 2, 0) },
    hip: { p: new THREE.Vector3(0.24, -0.25, -0.66), r: new THREE.Euler(0.03, 0.075, 0) },
    ads: { p: new THREE.Vector3(0.028, -0.2, -0.44), r: new THREE.Euler(0, 0, 0) },
    // the reload: rolled over to show the magazine well; for the bolt, turned to show the right side
    reload: { p: new THREE.Vector3(0.1, -0.075, -0.74), r: new THREE.Euler(0.1, 0.16, -0.62) },
    bolt: { p: new THREE.Vector3(0.1, -0.11, -0.74), r: new THREE.Euler(0.05, -0.55, 0.45) },
  };
  /** how far the eye sits behind the sight, and the hand camera's field of view while aiming */
  const aim = { eye: 0.26, fov: IRON_FOV };

  /** the aimed pose: the sight's line runs straight out of the eye, the eye `aim.eye` behind the sight */
  function aimPose() {
    if (!lm) return;
    const p = new THREE.Vector3();
    let pitch = 0;
    const m = sight?.model;
    if (m) { p.set(m.cx, m.axis, m.rear); aim.eye = m.eye; aim.fov = VM_FOV; }
    else if (lm.notch && lm.post) {
      // iron sights: the post's tip level with the top of the notch
      p.copy(lm.notch);
      pitch = Math.atan2(lm.notch.y - lm.post.y, lm.notch.z - lm.post.z);
      aim.eye = 0.3; aim.fov = IRON_FOV;
    } else {
      // no sights found (a handgun, a shotgun): the eye clears the frame and looks along it to the bead at the muzzle
      p.set(lm.cx, top.eyeY, 0.04);
      pitch = Math.atan2(p.y - top.frontY, p.z - top.muzzleZ);
      aim.eye = 0.3; aim.fov = IRON_FOV;
    }
    POSE.ads.r.set(pitch, 0, 0);
    POSE.ads.p.set(0, 0, -aim.eye).sub(p.applyEuler(POSE.ads.r));
  }

  const P = new THREE.Vector3(), R = new THREE.Vector3(), Pa = new THREE.Vector3(), Ra = new THREE.Vector3();

  function poseRig(dt: number) {
    if (!gun) return;
    // display: the rifle sways slowly; drag to turn it
    if (dragging) {
      turnBy(pend.x, pend.y);
      if (dt > 0) { spin.x += (pend.x / dt - spin.x) * 0.5; spin.y += (pend.y / dt - spin.y) * 0.5; }
      idleT = 0;
    } else {
      turnBy(spin.x * dt, spin.y * dt);
      const damp = Math.exp(-dt * 3.5);
      spin.x *= damp; spin.y *= damp;
      idleT += dt;
      if (idleT > 5) turn.slerp(qI, 1 - Math.exp(-dt * 1.2));
    }
    pend.x = pend.y = 0;
    // the sway calms while it is being looked at
    still += ((dragging || idleT < 5 ? 0.2 : 1) - still) * (1 - Math.exp(-dt * 2));
    Pa.copy(POSE.armory.p);
    if (touch) Pa.set(0.22, -0.02, -1.0); // a phone: the rifle fills the room the menu leaves
    Ra.set(POSE.armory.r.x + Math.sin(now * 0.4) * 0.05 * still, POSE.armory.r.y + Math.sin(now * 0.25) * 0.35 * still, Math.sin(now * 0.3) * 0.04 * still);

    // in hand: hip ↔ aimed along an arc (it dips and cants on the way, then settles), plus
    // breathing, sway, recoil and the reload
    const a = eInOut(adsT);
    const { hip, ads } = POSE;
    P.lerpVectors(hip.p, ads.p, a);
    R.set(hip.r.x + (ads.r.x - hip.r.x) * a, hip.r.y + (ads.r.y - hip.r.y) * a, 0);
    const arc = Math.sin(Math.PI * a);
    P.y -= arc * 0.03; P.x += arc * 0.012;
    R.z += arc * 0.17 * (wasAiming ? 1 : -0.6);
    const calm = 1 - a * 0.85;
    P.x += (Math.sin(now * 0.8) * 0.002 + sway.x) * calm;
    P.y += (Math.sin(now * 1.6) * 0.003 + sway.y) * calm;
    R.y += sway.x * 1.4 * calm;
    R.x += -sway.y * 1.2 * calm;
    P.x += spr.x; P.y += spr.y; R.z += spr.r; R.x += spr.y * 1.4;
    P.z += kick * 0.05 * (1 - a * 0.4);
    R.x += kick * (0.06 - a * 0.042);
    if (rl.tilt > 0) {
      const { reload: rp, bolt: bp } = POSE;
      const b = rl.bolt;
      const tx = rp.p.x + (bp.p.x - rp.p.x) * b, ty = rp.p.y + (bp.p.y - rp.p.y) * b, tz = rp.p.z + (bp.p.z - rp.p.z) * b;
      const rx = rp.r.x + (bp.r.x - rp.r.x) * b, ry = rp.r.y + (bp.r.y - rp.r.y) * b, rz = rp.r.z + (bp.r.z - rp.r.z) * b;
      const t = rl.tilt;
      P.set(P.x + (tx - P.x) * t, P.y + (ty - P.y) * t, P.z + (tz - P.z) * t);
      R.set(R.x + (rx - R.x) * t, R.y + (ry - R.y) * t, R.z + (rz - R.z) * t);
      // a hand working the rifle: it never holds quite still
      P.y += Math.sin(now * 5.2) * 0.003 * t;
    }

    const s = stance.v;
    rig.position.lerpVectors(Pa, P, s);
    qA.setFromEuler(eT.set(Ra.x, Ra.y, Ra.z)).premultiply(turn);
    qH.setFromEuler(eT.set(R.x, R.y, R.z));
    rig.quaternion.slerpQuaternions(qA, qH, s);
    rig.updateMatrixWorld();

    // looking down the rifle, max blending (no streak); iron sights drawn crisp
    const down = adsT > 0.5;
    gun.blend(down);
    // aimed, the rifle below the sight dims: it is out of focus, the eye is on the sight
    gun.u.uFade.value = 1 - eInOut(adsT) * (setup.optic === "iron" ? 0 : 0.35);
    if (!reloading) gun.u.uRounds.value = ammo >= 2 ? 1 : 0;
  }

  // ───── shooting ─────
  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();

  function spreadNow() {
    return adsT > 0.85 ? 0.0006 + Math.min(burst, 12) * 0.00022 : weapon.spread * (1 + Math.min(burst, 10) * 0.08) * (1 - adsT * 0.6);
  }

  function shoot() {
    if (!isInfinite(setup)) ammo--;
    burst++; stats.shots++;
    lastShot = now; kick = 1;
    gun!.u.uFlash.value = 1;
    flash.visible = true;
    flash.material.rotation = Math.random() * Math.PI;
    flash.scale.setScalar(0.09 + Math.random() * 0.06);
    audio.shot();
    if (inWar()) battle.alert?.(cam.position);
    const tc = weapon.tracer?.color ?? 0xff7a33;
    muzzleLight.position.copy(flash.position);
    muzzleLight.intensity = 1.2 + Math.random() * 0.5;
    heat = Math.min(1, heat + HEAT_PER_SHOT);
    heatU.uHeat.value = heat;

    // a shell throws a spread of pellets; any other round is one. Each pellet has its own line, and its own force:
    // full up close, thinning with the distance, nothing past its reach
    const pel = weapon.pellets, count = pel?.n ?? 1;
    const camDir = cam.getWorldDirection(new THREE.Vector3());
    right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const a2 = adsT > 0.5;
    // tracers leave from roughly where the muzzle is
    from.copy(cam.position).addScaledVector(right, a2 ? 0 : 0.17).addScaledVector(up, a2 ? -0.09 : -0.13).addScaledVector(camDir, 0.7);
    const lit = (stats.shots - 1) % (weapon.tracer?.every ?? 3) === 0;
    const foes = new Map<Enemy, { power: number; zone: Zone; at: THREE.Vector3; d: THREE.Vector3 }>();
    const plates = new Map<Target, { zone: Zone; at: THREE.Vector3; d: THREE.Vector3 }>();
    let steel = false;
    for (let k = 0; k < count; k++) {
      const sp = pel ? pel.cone * (1 - adsT * 0.4) : spreadNow(), r = Math.sqrt(Math.random()) * sp, a = Math.random() * Math.PI * 2;
      dir.set(Math.cos(a) * r, Math.sin(a) * r, -1).normalize().applyQuaternion(cam.quaternion);
      ray.set(cam.position, dir);
      ray.far = pel ? pel.reach : 400;
      const hits = ray.intersectObjects([...targets.live(), ...(inBattle() ? battle.live() : []), world.floor, world.berm], false);
      // cover in the way (a wall or the bench, when crouched behind it) stops the round before whatever it was aimed at
      const wall = inBattle() ? battle.blockRay(cam.position, dir, hits[0] ? hits[0].distance : ray.far) : null;
      const first = wall === null ? hits[0] : undefined;
      to.copy(first ? first.point : tv.copy(cam.position).addScaledVector(dir, wall ?? (pel ? pel.reach : 200)));
      const fall = pel && first ? THREE.MathUtils.lerp(1, pel.min, THREE.MathUtils.clamp((first.distance - pel.full) / (pel.far - pel.full), 0, 1)) : 1;
      const tgt = first?.object.userData.target as Target | undefined, foe = first?.object.userData.enemy as Enemy | undefined;
      if (!pel) {
        if (tgt) register(tgt, first!.object.userData.zone as Zone, first!.point);
        else if (foe) strike(foe, first!.object.userData.zone as Zone, first!.point, weapon.power ?? 1);
      } else if (tgt) {
        steel = true;
        if (!plates.has(tgt) || first!.object.userData.zone === "head") plates.set(tgt, { zone: first!.object.userData.zone as Zone, at: first!.point.clone(), d: dir.clone() });
      } else if (foe) {
        steel = true;
        const cur = foes.get(foe), z = first!.object.userData.zone as Zone;
        const pw = (weapon.power ?? 1) * fall;
        foes.set(foe, { power: (cur?.power ?? 0) + pw, zone: cur?.zone === "head" || z === "head" ? "head" : z, at: cur?.at ?? first!.point.clone(), d: cur?.d ?? dir.clone() });
      }
      if (!tgt && !foe) {
        if (first) targets.puff(first.point, now); else if (wall !== null) { targets.puff(to, now); glow(to, tc, 0.4, 0.08, 0.6); }
        if (!pel) streak = 0;
      }
      // the spark where it lands: bigger on steel and with distance, so a far hit still shows
      if (first && (!pel || k < 4 || tgt || foe)) {
        const metal = !!(tgt || foe), d = first.distance;
        glow(first.point, 0xffffff, 0.16 + d * 0.008, 0.07, 1);
        glow(first.point, tc, (metal ? 0.9 : 0.55) + d * 0.03, metal ? 0.18 : 0.12, metal ? 0.9 : 0.55);
      }
      // a pellet's streak: only some of them are lit
      if (lit && (!pel || k < 3)) {
        const tr = tracers[tracerNext];
        tracerNext = (tracerNext + 1) % tracers.length;
        const tdir = tv.copy(to).sub(from), len = tdir.length();
        if (len > 1) {
          tdir.divideScalar(len);
          tr.o.copy(from); tr.d.copy(tdir); tr.len = len; tr.t = 0; tr.on = true;
          tr.m.color.setHex(tc);
          tr.h.material.color.setHex(tc).lerp(whiteC, 0.55);
          tr.l.quaternion.setFromUnitVectors(yAxis, tdir);
          tr.l.position.copy(from); tr.l.scale.setScalar(0.0001); // placed properly on the next frame
          tr.l.visible = true;
        }
      }
    }
    // the pellets that struck, one hit each: a plate stands or falls, a foe takes all that landed on it
    if (pel) {
      for (const [t, h] of plates) { dir.copy(h.d); register(t, h.zone, h.at); }
      for (const [e, h] of foes) { dir.copy(h.d); strike(e, h.zone, h.at, h.power); }
      if (!steel) streak = 0;
    }
    // smoke off the muzzle: a bolt-action's every shot, an automatic's more of them the hotter it gets
    if (weapon.auto === false || Math.random() < 0.1 + heat * 0.4) {
      tv.copy(from).addScaledVector(camDir, 0.5);
      puffSmoke(tv, camDir, heat, 0.6 + heat * 0.8);
      if (heat > 0.7 && Math.random() < (heat - 0.6) * 0.8) puffSmoke(tv, camDir, heat, 0.3); // a hot barrel breathes two
    }

    // recoil: the muzzle climbs and wanders; the shooter pulls it back down
    const k = aimOn ? 0.75 : 1;
    recoil.p += weapon.recoil.up * (0.85 + Math.random() * 0.3) * k;
    recoil.y += ((Math.random() - 0.5) * 2 * weapon.recoil.side + weapon.recoil.drift * Math.min(burst, 12) / 6) * k;

    hud();
    if (ammo === 0 && !isInfinite(setup)) setTimeout(() => { if (phase === "live" || phase === "countdown") reload(); }, 220);
  }

  function register(t: Target, zone: Zone, at: THREE.Vector3) {
    const head = zone === "head";
    streak++;
    stats.hits++;
    if (head) stats.heads++;
    stats.bestStreak = Math.max(stats.bestStreak, streak);
    stats.longest = Math.max(stats.longest, t.dist);
    const m = mult(streak);
    // body 50, head 100, plus a point for every 1.25 m, times the streak multiplier and the mode's worth
    const pts = Math.round(((head ? 100 : 50) + t.dist * 0.8) * m * modeById(setup.mode).score);
    score += pts;
    targets.shatter(t, zone, at, dir, now);
    audio.ping(head, t.dist);
    ev.hit({ id: ++hitId, points: pts, head, dist: Math.round(t.dist), mult: m });
    // a fun round ends a moment after the last plate goes (the clock stops now)
    if (isClear(setup) && targets.up() === 0 && endAt < 0) { endAt = now + 0.8; firing = false; }
    hud();
  }

  /** battleground: a round lands on a foe (10 off its 10 health, so it drops); the streak and score run as on the range */
  function strike(e: Enemy, zone: Zone, at: THREE.Vector3, power = 1) {
    const head = zone === "head";
    const d = at.distanceTo(cam.position);
    streak++;
    stats.hits++;
    if (head) stats.heads++;
    stats.bestStreak = Math.max(stats.bestStreak, streak);
    stats.longest = Math.max(stats.longest, d);
    const killed = battle.damage(e, zone, dir, now, power);
    if (killed) stats.kills++;
    const m = mult(streak);
    const pts = Math.round((head ? 150 : 100) * m * (killed ? 1 : 0.3));
    score += pts;
    // 1 vs N: every foe you hit gives health back. A team battle gives none: everyone there is alike
    const heal = inWar() ? 0 : Math.min(maxHp() - hp, head ? HEAL_HEAD : HEAL_BODY);
    hp += heal;
    audio.ping(head, d);
    ev.hit({ id: ++hitId, points: pts, head, dist: Math.round(d), mult: m, heal });
    // the last foe down: the round ends a moment later
    if (battle.left() === 0 && endAt < 0) { endAt = now + 1; firing = false; }
    hud();
  }

  /** battleground: a round from a foe lands on you */
  function hurtPlayer(dmg: number, fromPos: THREE.Vector3) {
    if (phase !== "live" || dead || hp <= 0 || endAt >= 0) return;
    hp = Math.max(0, hp - dmg);
    hurtN++;
    // where it came from, against where you look: 0 straight ahead, + to the right
    const bearing = Math.atan2(fromPos.x - cam.position.x, -(fromPos.z - cam.position.z)) + cam.rotation.y;
    hurtDir = Math.atan2(Math.sin(bearing), Math.cos(bearing));
    audio.hurt();
    // the hit knocks the muzzle off line
    recoil.p += 0.012; recoil.y += (Math.random() - 0.5) * 0.024;
    nudge((Math.random() - 0.5) * 0.02, -0.012, (Math.random() - 0.5) * 0.02);
    streak = 0;
    hud();
    if (hp <= 0) { if (inWar()) goDown(); else over(); }
  }
  /** a team battle: you go down; your side fights on and you watch from a free camera */
  function goDown() {
    leaveGun();
    dead = true; fell = true; firing = false; aimOn = false; burst = 0;
    hud();
  }
  /** where a sound at (x, z) lies across your view: -1 full left, 1 full right */
  const panTo = (x: number, z: number) => {
    cam.getWorldDirection(tv);
    const fl = Math.hypot(tv.x, tv.z) || 1, rx = -tv.z / fl, rz = tv.x / fl, dx = x - cam.position.x, dz = z - cam.position.z, dl = Math.hypot(dx, dz) || 1;
    return Math.max(-1, Math.min(1, (dx * rx + dz * rz) / dl));
  };
  const foeHooks = {
    shot: (d: number, ally?: boolean, x?: number, z?: number, mg?: boolean) => { if (now - lastFoeSnd > 0.012) { lastFoeSnd = now; audio.foe(ally ? d * 1.3 : d, x === undefined || z === undefined ? 0 : panTo(x, z), !!mg); } },
    hurt: hurtPlayer,
    whiz: () => audio.whiz(),
    boom: (at: THREE.Vector3) => {
      const d = at.distanceTo(cam.position);
      if (now - lastBoom > 0.07) { lastBoom = now; audio.boom(d, panTo(at.x, at.z)); }
      if (!calm) shake = Math.max(shake, Math.max(0, 1 - d / 35));
    },
    blasted: (n: number) => { score += n * 100; stats.kills += n; ev.news({ text: `Your grenade: ${n} down`, tone: "us" }); hud(); },
    block: (at: THREE.Vector3) => { glow(at, 0xff7a33, 0.35 + at.distanceTo(cam.position) * 0.012, 0.09, 0.7); },
  };

  // ───── the reload ─────
  // A tactical reload (a round still chambered) ends with 30 + 1; from empty, the bolt is racked.
  // Timeline (s, at the AK's pace): tilt · press the catch · rock the magazine forward and out · it
  // drops · the new one comes up, hooks on at the front, rocks back and clicks home · (from empty:
  // the charging handle back and let go) · back to the shoulder.
  const T_TAC = 2.2, T_EMPTY = 2.75;

  function reload() {
    // a full magazine (and one up the spout, or not) is not worth changing
    if (dead || reloading || ammo >= weapon.mag || !gun || isInfinite(setup)) return;
    reloading = true; reloadT = 0; firing = false; aimOn = false;
    reloadEmpty = ammo === 0;
    roundsOut = ammo >= 2 ? 1 : 0;
    cues.clear();
    hud();
  }

  function stepReload(dt: number) {
    if (!reloading || !gun) { rl.tilt = rl.bolt = rl.dip = 0; return; }
    reloadT += dt;
    const total = reloadEmpty ? weapon.reloadEmpty : weapon.reload;
    const s = (reloadT / total) * (reloadEmpty ? T_EMPTY : T_TAC);
    const u = gun.u;
    const cue = (name: string, at: number, fn: () => void) => { if (s >= at && !cues.has(name)) { cues.add(name); fn(); } };

    const outAt = reloadEmpty ? 2.22 : 1.64;
    rl.tilt = ez(s / 0.3) * (1 - ez((s - outAt) / 0.5));
    rl.bolt = reloadEmpty ? ez((s - 1.6) / 0.18) * (1 - ez((s - 2.1) / 0.2)) : 0;
    // the eyes go down to the magazine well and back up
    rl.dip = ez((s - 0.22) / 0.3) * (1 - ez((s - 1.0) / 0.4));
    u.uRelease.value = s > 0.26 && s < 0.42 ? Math.sin(((s - 0.26) / 0.16) * Math.PI) : 0;

    // the magazine: rock forward about the front hook and out; the new one hooks on and rocks back
    // (an AR magazine drops straight out and is pushed straight up: no rock, a longer slide)
    const off = u.uMagOff.value;
    const rock = weapon.magFit === "rock" ? 1 : 0, slide = 1 - rock;
    if (s < 0.34) { u.uMagRot.value = 0; off.set(0, 0, 0); u.uMagVis.value = 1; }
    else if (s < 0.52) { const k = ez((s - 0.34) / 0.18); u.uMagRot.value = 0.42 * k * rock; off.set(0, -0.03 * k * k - 0.06 * k * slide, 0); u.uMagVis.value = 1; }
    else if (s < 0.98) { u.uMagVis.value = 0; }
    else if (s < 1.36) { const k = eOut((s - 0.98) / 0.38); u.uMagRot.value = 0.42 * rock; off.set(0, -0.3 + (0.294 - 0.004 * slide) * k, 0.05 * (1 - k) * rock); u.uMagVis.value = 1; }
    else if (s < 1.56) { const k = ez((s - 1.36) / 0.2); u.uMagRot.value = 0.42 * (1 - k) * rock; off.set(0, -(0.006 + 0.004 * slide) * (1 - k), 0); }
    else { u.uMagRot.value = 0; off.set(0, 0, 0); }
    u.uRounds.value = s < 0.98 ? roundsOut : 1;
    if (reloadEmpty) u.uBolt.value = s < 1.74 ? 0 : s < 1.88 ? ez((s - 1.74) / 0.14) : s < 2.0 ? 1 : s < 2.05 ? 1 - (s - 2) / 0.05 : 0;

    cue("cloth", 0, () => audio.cloth());
    cue("release", 0.29, () => audio.release());
    cue("out", 0.36, () => audio.magOut());
    cue("drop", 0.52, dropMag);
    cue("fetch", 0.95, () => audio.cloth());
    cue("hook", 1.34, () => audio.hook());
    cue("seat", 1.56, () => { audio.seat(); nudge(0.02, 0.11, -0.55); });
    if (reloadEmpty) {
      cue("back", 1.75, () => audio.boltBack());
      cue("home", 2.0, () => { audio.boltHome(); nudge(-0.02, 0.08, 0.35); });
    }
    if (reloadT >= total) {
      reloading = false;
      ammo = reloadEmpty || weapon.noChamber ? weapon.mag : weapon.mag + 1;
      u.uMagRot.value = 0; off.set(0, 0, 0); u.uMagVis.value = 1; u.uBolt.value = 0; u.uRelease.value = 0;
      rl.tilt = rl.bolt = rl.dip = 0;
      hud();
    }
  }

  // the magazine leaves the rifle: from the hand camera into the range (the hand camera is narrower,
  // so its space is stretched across to look the same), then it falls, tumbling
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion();
  function dropMag() {
    if (!drop || !gun || !lm) return;
    const u = gun.u;
    rig.updateMatrixWorld();
    cam.updateMatrixWorld();
    const k = Math.tan((cam.fov * D2R) / 2) / Math.tan((vmCam.fov * D2R) / 2);
    fall.m0.copy(cam.matrixWorld).multiply(M.makeScale(k, k, 1)).multiply(rig.matrixWorld)
      .multiply(M.makeTranslation(lm.pivot.x + u.uMagOff.value.x, lm.pivot.y + u.uMagOff.value.y, lm.pivot.z + u.uMagOff.value.z))
      .multiply(M.makeRotationX(u.uMagRot.value))
      .multiply(M.makeTranslation(lm.magMid.x - lm.pivot.x, lm.magMid.y - lm.pivot.y, lm.magMid.z - lm.pivot.z));
    fall.c0.setFromMatrixPosition(fall.m0);
    fall.v0.set(0.05 + Math.random() * 0.1, -0.35, -0.9).applyQuaternion(cam.quaternion);
    fall.axis.set(1, 0, 0.25 * (Math.random() - 0.5)).normalize().applyQuaternion(cam.quaternion);
    fall.w = -(5 + Math.random() * 3);
    fall.on = true; fall.t = 0; fall.hit = false; fall.s = 0;
    drop.u.uS.value = 0; drop.u.uFade.value = 1; drop.u.uRounds.value = roundsOut;
    drop.points.matrix.copy(fall.m0);
    drop.points.matrixWorldNeedsUpdate = true;
    drop.points.visible = true;
  }

  function stepFall(dt: number) {
    if (!drop || !fall.on) return;
    if (!fall.hit) {
      fall.t += dt;
      const t = fall.t;
      V.copy(fall.c0).addScaledVector(fall.v0, t);
      V.y -= 4.9 * t * t;
      const overBench = !inBattle() && Math.abs(V.x) < BENCH.halfW && V.z > BENCH.z0 && V.z < BENCH.z1;
      const ground = overBench ? BENCH.top : 0;
      Q.setFromAxisAngle(fall.axis, fall.w * t);
      M.makeTranslation(V.x, V.y, V.z).multiply(M2.makeRotationFromQuaternion(Q)).multiply(new THREE.Matrix4().makeTranslation(-fall.c0.x, -fall.c0.y, -fall.c0.z)).multiply(fall.m0);
      drop.points.matrix.copy(M);
      drop.points.matrixWorldNeedsUpdate = true;
      if (V.y - 0.05 <= ground) {
        fall.hit = true;
        drop.u.uGround.value = ground;
        if (overBench) audio.clatter();
        else { drop.points.visible = false; fall.on = false; }
      } else if (t > 2) { drop.points.visible = false; fall.on = false; }
    } else {
      fall.s += dt;
      drop.u.uS.value = fall.s;
      if (fall.s > 1.3) { drop.points.visible = false; fall.on = false; }
    }
  }

  // ───── the round ─────
  /** the fun round: every plate within reach stands at once and stays until hit */
  function raiseAll() {
    const mode = modeById(setup.mode);
    for (const t of targets.free()) {
      if (-t.z > mode.reach + 2) continue;
      const moving = t.dist >= 12 && Math.random() < mode.moving;
      targets.raise(t, Infinity, moving ? 1.1 + Math.random() * 1.2 : 0);
      stats.shown++;
    }
    audio.rise(30);
  }

  function spawn(dt: number) {
    if (isClear(setup)) return;
    const mode = modeById(setup.mode);
    const progress = setup.secs > 0 ? 1 - timeLeft / setup.secs : Math.min(1, played / 90);
    const want = mode.crowd[0] + Math.round(progress * (mode.crowd[1] - mode.crowd[0]));
    spawnIn -= dt;
    if (targets.up() >= want || spawnIn > 0) return;
    // only the lanes within this difficulty's reach (by depth, so the wide ones at the edge count too)
    const free = targets.free().filter((t) => -t.z <= mode.reach + 2);
    if (!free.length) return;
    // a mix of near, middle and far steel: thirds of this difficulty's reach, weighted so that the far third is the rarest on easy and medium
    const r = Math.random(), [pn, pm] = mode.mix, third = (mode.reach + 2) / 3;
    const zone = r < pn ? 0 : r < pn + pm ? 1 : 2;
    const band = free.filter((t) => Math.min(2, Math.floor(-t.z / third)) === zone);
    const pool = band.length ? band : free;
    const t = pool[Math.floor(Math.random() * pool.length)];
    const hold = (2 + (t.dist / 75) * 2.4) * (1 - 0.22 * progress) * (0.85 + Math.random() * 0.3) * mode.hold;
    // hard: some plates slide along their track (a moving plate gets a little longer)
    const moving = t.dist >= 12 && Math.random() < mode.moving;
    targets.raise(t, moving ? hold * 1.25 : hold, moving ? 1.1 + Math.random() * 1.2 : 0);
    audio.rise(t.dist);
    stats.shown++;
    spawnIn = mode.gap[0] + Math.random() * (mode.gap[1] - mode.gap[0]);
  }

  function resetRifle() {
    reloading = false; rl.tilt = rl.bolt = rl.dip = 0;
    if (gun) { const u = gun.u; u.uMagRot.value = 0; u.uMagOff.value.set(0, 0, 0); u.uMagVis.value = 1; u.uBolt.value = 0; u.uRelease.value = 0; u.uRounds.value = 1; }
    fall.on = false;
    if (drop) drop.points.visible = false;
  }

  function begin() {
    score = 0; streak = 0; burst = 0; hitId = 0;
    // (a full magazine every round, whatever the last one ended on or the rifle held)
    if (weapon.id !== setup.weapon) { weapon = weaponById(setup.weapon); void load(true); }
    ammo = weapon.mag; reloading = false; reloadT = 0; reloadEmpty = false; roundsOut = 1;
    // (a new round starts its own count: the numbers must not carry over from the last one)
    stats.shots = stats.hits = stats.heads = stats.kills = stats.bestStreak = stats.longest = stats.shown = 0;
    hp = maxHp(); hurtN = 0; hurtDir = 0; lastFoeSnd = -1; dead = inWar() && !!setup.battle.watch; fell = false;
    battle = inWar() ? war : solo;
    solo.clear(); war.clear();
    { const you = inWar() ? youSpot() : null; px = you ? you.x : 0; pz = you ? you.z : 0; } gy = 0; py = EYE_STAND;
    mount = gunBy = null; mgHeat = 0; mgJam = false; mgNext = 0;
    jy = jv = 0; grenades = NADES; nadeIn = NADE_BACK; throwIn = 0; shake = 0; lastBoom = -1;
    // (the battle field is long: thinner haze, so the far side still shows)
    (world.scene.fog as THREE.FogExp2).density = inWar() ? 0.005 : 0.0085;
    world.berm.position.z = inWar() ? MID_Z - HALF_Z - 10 : -FAR - 4; vx = 0; vz = 0; crouchTog = false; stopMoving();
    showBench(!inBattle());
    // an empty arena in either battle: no overhead baffles, booth, marks or plate stands; only the 1-vs-N line keeps its side baffles
    showFurniture(!inBattle(), !inWar());
    if (inWar() && weapon.id !== "m24") void fetch(weaponById("m24").model).catch(() => {}); // warm the cache: a sniper's rifle is taken up mid-fight
    if (inBattle()) { speed = 1; battle.arm?.({ auto: weapon.auto !== false, power: weapon.pellets?.aiPower ?? weapon.power ?? 1, rpm: weapon.rpm }); battle.begin(setup.battle, !isInfinite(setup)); }
    // the commander starts above and behind your side, looking down the field
    if (dead) { py = 80; pz = sideZ(0, 120); view.pitch = -0.6; }
    turn.identity(); spin.x = spin.y = 0; idleT = 99; // back in the armory the rifle sits as built
    timeLeft = Math.max(0, setup.secs); played = 0; endAt = -1; countLeft = 3; lastCount = 4; spawnIn = 0.4;
    targets.reset();
    gsap.to(stance, { v: 1, duration: 0.9, ease: "power3.inOut" });
    setPhase("countdown");
    hud();
  }

  /** a battleground round ends: every foe dropped (won), or your health gone (lost) */
  function overBattle() {
    const won = inWar() ? battle.winner?.() === 0 || battle.left() === 0 : battle.left() === 0 && hp > 0;
    if (won && hp > 0 && !dead) score += hp * 10;
    if (won && inWar()) score += battle.mates() * 20; // health left is worth something
    const prev = readBest(setup), isBest = score > prev;
    if (isBest) { try { localStorage.setItem(bestKey(setup), String(score)); } catch { /* private mode: the best is not kept */ } }
    const took = Math.round(played * 100) / 100;
    const res: Result = {
      score,
      shots: stats.shots,
      hits: stats.hits,
      heads: stats.heads,
      accuracy: stats.shots ? stats.hits / stats.shots : 0,
      headRate: stats.hits ? stats.heads / stats.hits : 0,
      bestStreak: stats.bestStreak,
      longest: Math.round(stats.longest),
      shown: 0,
      best: Math.max(prev, score),
      isBest: isBest && score > 0,
      clear: false, time: took,
      battle: { won, kills: battle.kills(), mine: stats.kills, total: battle.total(), hp, taken: hurtN, war: inWar() ? { left: battle.mates() + (dead ? 0 : 1), of: battle.matesOf() + (setup.battle.watch ? 0 : 1), fell, report: battle.report?.() } : undefined },
    };
    battle.clear();
    setPhase("over");
    ev.result(res);
    ev.best(res.best);
    hud();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }

  function over() {
    firing = false; aimOn = false;
    resetRifle();
    targets.drop();
    audio.end();
    if (inBattle()) { overBattle(); return; }
    const clear = isClear(setup), prev = readBest(setup);
    const took = Math.round(played * 100) / 100;
    const isBest = clear ? stats.hits > 0 && targets.up() === 0 && (prev === 0 || took < prev) : score > prev;
    const saved = clear ? took : score;
    if (isBest) { try { localStorage.setItem(bestKey(setup), String(saved)); } catch { /* private mode: the best is not kept */ } }
    setPhase("over");
    ev.result({
      score,
      shots: stats.shots,
      hits: stats.hits,
      heads: stats.heads,
      accuracy: stats.shots ? stats.hits / stats.shots : 0,
      headRate: stats.hits ? stats.heads / stats.hits : 0,
      bestStreak: stats.bestStreak,
      longest: Math.round(stats.longest),
      shown: stats.shown,
      best: clear ? (isBest ? took : prev) : Math.max(prev, score),
      isBest: isBest && (clear || score > 0),
      clear, time: took,
    });
    ev.best(clear ? (isBest ? took : prev) : Math.max(prev, score));
    hud();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }

  // ───── input ─────
  const lock = () => {
    wantLock = true;
    ev.error(null);
    try {
      const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => ev.error("Click once more to take the mouse."));
    } catch {
      ev.error("Click once more to take the mouse.");
    }
  };
  const onLock = () => {
    locked = document.pointerLockElement === canvas;
    if (locked) {
      ev.error(null);
      if (!wantLock) return;
      wantLock = false;
      if (phase === "paused") setPhase(pausedFrom);
      else if (phase === "armory" || phase === "over") begin();
    } else pauseRound();
  };
  const onLockError = () => ev.error("Click once more to take the mouse.");
  /** turn the view by a mouse's counts or a thumb's pixels; slower through glass: the turn follows what the eye sees */
  const turnView = (dx: number, dy: number, sens: number) => {
    const o = optic();
    // through the rifle's own scope the turn eases by the square root of the magnification (a full 1/zoom feels too sluggish)
    const seen = THREE.MathUtils.lerp(1, (weapon.scope ? Math.sqrt(weapon.scope.zoom) : o.mag) ?? Math.tan((HIP_FOV * D2R) / 2) / Math.tan((cam.fov * D2R) / 2), eInOut(adsT));
    const k = 1 / Math.max(1, seen);
    view.yaw -= dx * sens * k;
    view.pitch -= dy * sens * k;
    // the range and the 1-vs-N line look down the lane; a team battle is open ground, so the view turns all the way round
    if (inWar()) { view.yaw = Math.atan2(Math.sin(view.yaw), Math.cos(view.yaw)); view.pitch = THREE.MathUtils.clamp(view.pitch, -1.4, 1.4); }
    else { view.yaw = THREE.MathUtils.clamp(view.yaw, -1.05, 1.05); view.pitch = THREE.MathUtils.clamp(view.pitch, -0.4, 0.45); }
    sway.x = THREE.MathUtils.clamp(sway.x - dx * 0.00012, -0.025, 0.025);
    sway.y = THREE.MathUtils.clamp(sway.y + dy * 0.0001, -0.02, 0.02);
  };
  const onMove = (e: MouseEvent) => { if (locked) turnView(e.movementX, e.movementY, SENS); };
  // the rifle on display turns under a mouse or a finger
  const onDragStart = (e: PointerEvent) => {
    if (locked || phase !== "armory" || e.target !== canvas || dragging || (e.pointerType === "mouse" && e.button !== 0)) return;
    dragging = true; dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; spin.x = spin.y = 0;
  };
  const onDrag = (e: PointerEvent) => {
    if (!dragging || e.pointerId !== dragId) return;
    pend.x += (e.clientX - lastX) * 0.008;
    pend.y += (e.clientY - lastY) * 0.008;
    lastX = e.clientX; lastY = e.clientY;
  };
  const onDragEnd = (e: PointerEvent) => { if (e.pointerId === dragId) { dragging = false; dragId = -1; } };
  const pauseRound = () => {
    if (phase !== "live" && phase !== "countdown") return;
    pausedFrom = phase;
    firing = false; aimOn = false;
    stopMoving(); // (a key let go while paused would stay held)
    setPhase("paused");
    hud();
  };
  const setAim = (on: boolean) => {
    if (on === aimOn || (on && mount)) return;
    aimOn = on;
    if (on) { aimDownAt = now; audio.aimIn(setup.optic !== "iron"); nudge(0, -0.015, 0.12); }
    else audio.aimOut();
    hud();
  };
  const pull = () => {
    if (mount) { if (phase === "live") firing = true; return; }
    if (phase !== "live" || reloading) return;
    firing = true; burst = 0;
    if (ammo === 0) { audio.dry(); reload(); }
  };
  const onDown = (e: MouseEvent) => {
    if (!locked) return;
    if (e.button === 0) pull();
    else if (e.button === 2) {
      if (reloading) return;
      setAim(!aimOn);
    }
  };
  const onUp = (e: MouseEvent) => {
    if (e.button === 0) { firing = false; burst = 0; }
    // held past a quarter second: it was a hold, so letting go lowers the sight
    if (e.button === 2 && aimOn && now - aimDownAt > 0.25) setAim(false);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!locked) return;
    if (e.code === "KeyR" && phase === "live" && !mount) reload();
    if (e.code === "KeyE" && !e.repeat) toggleGun();
    if (e.code === "KeyM") toggleMute();
    if (inWar() && !e.repeat) {
      if (e.code === "KeyF") join();
      if (e.code === "KeyT") toggleSpeed();
    }
    if (inBattle()) {
      // Ctrl is the crouch: keep the browser from taking Ctrl+D (bookmark), Ctrl+A and the like while it is held
      if (e.ctrlKey && (phase === "live" || phase === "countdown")) e.preventDefault();
      if (e.code === "KeyA" || e.code === "ArrowLeft") keyL = true;
      if (e.code === "KeyD" || e.code === "ArrowRight") keyR = true;
      if (e.code === "KeyW" || e.code === "ArrowUp") keyF = true;
      if (e.code === "KeyS" || e.code === "ArrowDown") keyB = true;
      if ((e.code === "ControlLeft" || e.code === "ControlRight" || e.code === "ShiftLeft" || e.code === "ShiftRight") && !crouchHold) { crouchHold = true; syncCrouch(); hud(); }
      if (e.code === "Space") { e.preventDefault(); if (dead) rise = true; else if (!e.repeat) jump(); }
      if (e.code === "KeyG" && !e.repeat) throwNade();
      if (e.code === "KeyC" && !e.repeat && phase === "live") { crouchTog = !crouchTog; syncCrouch(); hud(); }
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === "Space") rise = false;
    if (e.code === "KeyA" || e.code === "ArrowLeft") keyL = false;
    if (e.code === "KeyD" || e.code === "ArrowRight") keyR = false;
    if (e.code === "KeyW" || e.code === "ArrowUp") keyF = false;
    if (e.code === "KeyS" || e.code === "ArrowDown") keyB = false;
    if ((e.code === "ControlLeft" || e.code === "ControlRight" || e.code === "ShiftLeft" || e.code === "ShiftRight") && crouchHold) { crouchHold = false; syncCrouch(); hud(); }
  };
  // a long press on a phone would open the menu
  const onMenu = (e: Event) => { if (touch || locked || phase !== "armory") e.preventDefault(); };
  const onHidden = () => {
    if (!document.hidden) return;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    if (touch) pauseRound();
  };

  let muted = false;
  let lookSpeed = 1;
  const toggleMute = () => { muted = !muted; audio.setMuted(muted); ev.muted(muted); };

  // a phone has no mouse to lock (and its taps would come through as clicks too): only the drag and the on-screen buttons
  if (!touch) {
    document.addEventListener("pointerlockchange", onLock);
    document.addEventListener("pointerlockerror", onLockError);
    addEventListener("mousemove", onMove);
    addEventListener("mousedown", onDown);
    addEventListener("mouseup", onUp);
    addEventListener("keydown", onKey);
    addEventListener("keyup", onKeyUp);
  }
  canvas.addEventListener("pointerdown", onDragStart);
  addEventListener("pointermove", onDrag);
  addEventListener("pointerup", onDragEnd);
  addEventListener("pointercancel", onDragEnd);
  addEventListener("contextmenu", onMenu);
  document.addEventListener("visibilitychange", onHidden);

  // ───── frame ─────
  const pxSize = (fov: number) => (0.003 * h * renderer.getPixelRatio()) / (2 * Math.tan((fov * D2R) / 2));
  function sizePoints() {
    const pr = renderer.getPixelRatio();
    if (gun) { gun.u.uSize.value = pxSize(vmCam.fov); gun.u.uMax.value = 3.2 * pr; }
    if (drop) { drop.u.uSize.value = pxSize(cam.fov); drop.u.uMax.value = 3.2 * pr; }
  }
  function resize() {
    w = canvas.clientWidth || 1; h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    cam.aspect = vmCam.aspect = w / h;
    cam.updateProjectionMatrix(); vmCam.updateProjectionMatrix();
    sizePoints();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  /** the lens: where it is on screen, how big; then the range through it, into its texture */
  function drawLens() {
    const s = sight;
    if (!s?.lens || !s.model.lens) return;
    const pr = renderer.getPixelRatio();
    const lu = s.lens.u;
    V.set(s.model.cx, s.model.axis, s.model.lens.z).applyMatrix4(rig.matrixWorld);
    const rN = s.model.lens.r / (Math.max(0.02, -V.z) * Math.tan((vmCam.fov * D2R) / 2));
    V.project(vmCam);
    lu.uCenter.value.set(V.x, V.y);
    lu.uR.value = rN;
    lu.uAspect.value = w / h;
    lu.uRes.value.set(w * pr, h * pr);
    lu.uOn.value = ez((adsT - 0.45) / 0.45);
    if (lu.uOn.value <= 0) return;

    // a camera as narrow as the lens at this magnification, looking where the shot goes
    const tE = (rN * Math.tan((HIP_FOV * D2R) / 2)) / (weapon.scope?.zoom ?? optic().mag ?? 1) * 1.04;
    rtCam.fov = 2 * Math.atan(tE) / D2R;
    rtCam.position.copy(cam.position);
    rtCam.quaternion.copy(cam.quaternion);
    rtCam.updateProjectionMatrix();
    const size = Math.min(1024, Math.max(192, Math.ceil((rN * 1.04 * h * pr) / 64) * 64));
    if (size !== rtSize) { rtSize = size; rt.setSize(size, size); }
    const scale = size / (2 * tE);
    world.update(now, rtCam, scale);
    targets.fx.uScale.value = scale;
    if (drop) drop.u.uSize.value = (0.003 * size) / (2 * tE);
    world.scene.background = BG_RT;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(world.scene, rtCam);
    renderer.setRenderTarget(null);
    world.scene.background = BG;
  }

  let raf = 0, last = performance.now(), disposed = false, timeScale = 1;
  function frame(ms: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ms - last) / 1000) * timeScale;
    last = ms;
    const running = phase !== "paused";
    if (running) now += dt;

    if (phase === "countdown") {
      countLeft -= dt;
      const c = Math.ceil(countLeft);
      if (c !== lastCount && c > 0) { lastCount = c; ev.count(c); audio.beep(false); }
      if (countLeft <= 0) { ev.count(0); audio.beep(true); setPhase("live"); if (isClear(setup)) raiseAll(); setTimeout(() => ev.count(null), 650); }
    } else if (phase === "live") {
      if (endAt < 0) played += dt;
      if (setup.secs > 0) timeLeft = Math.max(0, timeLeft - dt);
      if (inBattle()) {
        if (dead) {
          // fallen: fly where you look (W/S along the view, A/D across), or with the stick
          const fx = (keyR ? 1 : 0) - (keyL ? 1 : 0) + padDir, ff = (keyF ? 1 : 0) - (keyB ? 1 : 0) - padZ;
          cam.getWorldDirection(fv);
          rv.set(-fv.z, 0, fv.x).normalize();
          const k = 16 * dt;
          px += (rv.x * fx + fv.x * ff) * k; pz += (rv.z * fx + fv.z * ff) * k; py += fv.y * ff * k;
          pz = Math.max(MID_Z - HALF_Z, Math.min(MID_Z + HALF_Z, pz));
          px = Math.max(-ARENA_X, Math.min(ARENA_X, px));
          // Space straight up, Ctrl or Shift straight down
          py += ((rise ? 1 : 0) - (crouchHold ? 1 : 0)) * 30 * dt;
          py = Math.max(1.2, Math.min(SKY, py));
        } else if (mount) {
          px = mount.x - Math.sin(mount.rest) * 0.25; pz = mount.z - Math.cos(mount.rest) * 0.25;
          vx = vz = jy = jv = 0;
        } else {
          // the jump falls back, and grenades come back one at a time
          if (jy > 0 || jv > 0) {
            jv -= FALL * dt;
            jy = Math.max(0, jy + jv * dt);
            if (jy === 0) { jv = 0; nudge(0, -0.03, 0.15); }
          }
          if (inWar() && grenades < NADES && (nadeIn -= dt) <= 0) { nadeIn = NADE_BACK; grenades++; }
          // strafe along the line (slower crouched), and the eye drops or rises with the crouch; in a team battle the arena is open
          const open = inWar(), xLim = open ? ARENA_X - 2 : PLAYER_X, zLo = open ? MID_Z - HALF_Z + 1 : PLAYER_Z_MIN, zHi = open ? MID_Z + HALF_Z - 1 : PLAYER_Z_MAX;
          const ix = Math.max(-1, Math.min(1, (keyR ? 1 : 0) - (keyL ? 1 : 0) + padDir));
          const iz = Math.max(-1, Math.min(1, (keyB ? 1 : 0) - (keyF ? 1 : 0) + padZ));
          if (open) {
            // open ground: W/S/A/D go where you are looking (turn the view, and forward turns with it)
            const c = Math.cos(view.yaw), sn = Math.sin(view.yaw);
            let tx = ix * c + iz * sn, tz = -ix * sn + iz * c;
            const m = Math.hypot(tx, tz);
            if (m > 1) { tx /= m; tz /= m; }
            const sp = crouch ? 2.6 : 5;
            vx += (tx * sp - vx) * Math.min(1, dt * 10);
            vz += (tz * sp - vz) * Math.min(1, dt * 10);
          } else {
            vx += (ix * (crouch ? 2.6 : 5) - vx) * Math.min(1, dt * 10);
            vz += (iz * (crouch ? 2.2 : 4) - vz) * Math.min(1, dt * 10);
          }
          const wasX = px, wasZ = pz;
          px = Math.max(-xLim, Math.min(xLim, px + vx * dt));
          if (Math.abs(px) >= xLim) vx = 0;
          // forward and back: up to just behind the walls, and a few metres back
          pz = Math.max(zLo, Math.min(zHi, pz + vz * dt));
          if (pz <= zLo || pz >= zHi) vz = 0;
          if (open) { const at = { x: px, z: pz }; pushOut(at, wasX, wasZ, 0.4, 0, gy + jy); px = at.x; pz = at.z; gy = floorAt(px, pz, gy); }
        }
        cam.position.set(px, py + (dead ? 0 : jy), pz);
        battle.update(dead && inWar() ? dt * speed : dt, now, cam.position, foeHooks, dead ? 0 : Math.max(Math.abs(vx) / 5, Math.abs(vz) / 4), !dead);
        if (inWar()) {
          for (const n of battle.news?.() ?? []) ev.news(n);
          gunBy = dead || mount ? null : battle.gunNear?.(px, gy, pz) ?? null;
          if (mapCtx && (mapIn -= dt) <= 0) {
            mapIn = 0.2;
            cam.getWorldDirection(fv);
            battle.minimap?.(mapCtx, mapCtx.canvas.width, mapCtx.canvas.height, cam.position.x, cam.position.z, fv.x, fv.z);
          }
        }
        // a team battle ends when their side is gone, or yours is (you fallen, and nobody left standing)
        if (inWar() && endAt < 0 && (battle.left() === 0 || battle.winner?.() != null || (dead && battle.mates() === 0))) { endAt = now + 1.2; firing = false; }
      } else spawn(dt);
      timeEmit -= dt;
      if (timeEmit <= 0) { timeEmit = 0.1; hud(); }
      if (setup.secs > 0 && timeLeft <= 0) over();
      else if (endAt >= 0 && now >= endAt) over();
    }

    if (running) {
      // full auto while the trigger is held
      const interval = 60 / weapon.rpm;
      if (mount) {
        // (it cools while you hold your fire; seized, it has to cool right down first)
        if (firing && phase === "live" && !mgJam) {
          if (mgNext < now) mgNext = now;
          while (mgNext <= now && !mgJam) { mgShot(); mgNext += MG_EVERY; }
        } else mgHeat = Math.max(0, mgHeat - dt * 0.3);
        if (mgJam && mgHeat < 0.35) mgJam = false;
      } else if (mgHeat > 0) mgHeat = Math.max(0, mgHeat - dt * 0.3);
      if (!mount && firing && phase === "live" && !reloading && ammo > 0 && !dead && gun) { // (no rifle in hand while a new one loads)
        if (nextShot < now) nextShot = now;
        while (nextShot <= now && ammo > 0) { shoot(); nextShot += interval; if (weapon.auto === false) { firing = false; break; } }
        if (ammo === 0) firing = false;
      }
      stepReload(dt);
      stepFall(dt);
      targets.update(dt, () => {});

      // recoil settles: slowly while firing, quickly after
      const settle = Math.exp(-dt * (firing ? 1.3 : 6.5));
      recoil.p *= settle; recoil.y *= settle;
      kick *= Math.exp(-dt * 16);
      sway.x *= Math.exp(-dt * 7); sway.y *= Math.exp(-dt * 7);
      // the spring: stiff, lightly damped, so it rings a couple of times and stops
      for (const [k, v] of [["x", "vx"], ["y", "vy"], ["r", "vr"]] as const) {
        spr[v] += (-240 * spr[k] - 15 * spr[v]) * dt;
        spr[k] += spr[v] * dt;
      }
      if (gun) {
        gun.u.uFlash.value *= Math.exp(-dt * 30);
        if (!reloading && lastShot >= 0) { const k = (now - lastShot) / (interval * 0.85); gun.u.uBolt.value = k < 1 ? Math.sin(k * Math.PI) : 0; }
      }
      if (now - lastShot > 0.04) flash.visible = false;
      for (const tr of tracers) {
        if (!tr.on) continue;
        tr.t += dt;
        const travel = TRACER_SPEED * tr.t, head = Math.min(travel, tr.len), tail = Math.max(0, travel - TRACER_TAIL);
        if (tail >= tr.len) { tr.on = false; tr.l.visible = false; tr.h.visible = false; continue; }
        tv.copy(tr.o).addScaledVector(tr.d, (head + tail) / 2);
        const dist = cam.position.distanceTo(tv);
        const r = 0.005 + dist * 0.001; // widens with distance so it stays a visible line
        tr.l.position.copy(tv);
        tr.l.scale.set(r, Math.max(head - tail, 0.01), r);
        // the bead rides the head until the round lands (the spark takes over there)
        tr.h.visible = travel < tr.len;
        if (tr.h.visible) { tr.h.position.copy(tr.o).addScaledVector(tr.d, head); tr.h.scale.setScalar(0.14 + dist * 0.014); }
      }
      muzzleLight.intensity *= Math.exp(-dt * 45);

      // the barrel cools once firing has stopped; while it is hot it keeps breathing thin smoke
      if (now - lastShot > 0.3 && heat > 0) { heat = Math.max(0, heat - dt * HEAT_COOL); heatU.uHeat.value = heat; }
      if (heat > 0.45 && phase === "live") {
        wispIn -= dt;
        if (wispIn <= 0) {
          wispIn = 0.9 - heat * 0.4 + Math.random() * 0.3;
          cam.getWorldDirection(dir);
          right.set(1, 0, 0).applyQuaternion(cam.quaternion);
          up.set(0, 1, 0).applyQuaternion(cam.quaternion);
          const a2 = adsT > 0.5;
          from.copy(cam.position).addScaledVector(right, a2 ? 0 : 0.17).addScaledVector(up, a2 ? -0.09 : -0.13).addScaledVector(dir, 1.2);
          puffSmoke(from, dir, heat * 0.4, 0.12);
        }
      }
      for (const p of smoke) {
        if (!p.on) continue;
        p.t += dt;
        const k = p.t / p.life;
        if (k >= 1) { p.on = false; p.s.visible = false; continue; }
        p.v.multiplyScalar(Math.exp(-dt * 1.3)); p.v.y += 0.3 * dt; // slows, and rises
        p.s.position.addScaledVector(p.v, dt);
        p.m.opacity = p.peak * Math.min(1, p.t / 0.12) * Math.pow(1 - k, 1.6);
        p.s.scale.setScalar(p.size * (1 + 2.4 * Math.sqrt(k)));
        p.m.rotation += p.spin * dt;
      }
      for (const g of glows) {
        if (!g.on) continue;
        g.t += dt;
        const k = g.t / g.life;
        if (k >= 1) { g.on = false; g.s.visible = false; continue; }
        g.m.opacity = g.peak * (1 - k) * (1 - k);
        g.s.scale.setScalar(g.size * (1 + 0.7 * k));
      }
    }

    // aim: the rifle comes up over the optic's raise time (slower for a heavy gun); the view narrows late, once it is nearly there
    const o = optic();
    const aiming = aimOn && (phase === "live" || phase === "countdown") && !reloading;
    wasAiming = aiming;
    const before = adsT;
    adsT = cl(adsT + (aiming ? dt : -dt) / (o.raise * weapon.handling));
    if (aiming && before < 0.96 && adsT >= 0.96) nudge(0.004, -0.05, -0.32);
    const zoom = THREE.MathUtils.lerp(1, o.zoom, ez((adsT - 0.3) / 0.7));
    const fov = 2 * Math.atan(Math.tan((HIP_FOV * D2R) / 2) / zoom) / D2R;
    if (Math.abs(fov - cam.fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const vfov = THREE.MathUtils.lerp(VM_FOV, aim.fov, eInOut(adsT));
    if (Math.abs(vfov - vmCam.fov) > 1e-3) { vmCam.fov = vfov; vmCam.updateProjectionMatrix(); sizePoints(); }

    // the view: in the armory it drifts; in a round it is the shooter's aim plus recoil (and the
    // glance down at the magazine well during a reload)
    if (phase === "armory" || phase === "loading") {
      cam.rotation.set(-0.02 + Math.sin(now * 0.11) * 0.015, Math.sin(now * 0.07) * 0.12, 0);
    } else {
      const mag = weapon.scope?.zoom ?? o.mag;
      const breathe = adsT * (mag ? 0.00028 * mag : 0.00015);
      cam.rotation.set(view.pitch + recoil.p - rl.dip * 0.28 + Math.sin(now * 1.3) * breathe, view.yaw + recoil.y + Math.sin(now * 0.7) * breathe * 0.8, 0);
    }
    if (mount) {
      // the gun swings only so far either way
      const mid = mount.rest + Math.PI, off = Math.atan2(Math.sin(view.yaw - mid), Math.cos(view.yaw - mid));
      view.yaw = mid + THREE.MathUtils.clamp(off, -1.5, 1.5);
      view.pitch = THREE.MathUtils.clamp(view.pitch, -0.7, 0.3);
      war.aimGun?.(view.yaw + recoil.y - Math.PI, view.pitch + recoil.p);
    }
    // the eye: where the shooter has strafed to, and how low the crouch has brought it
    if (!dead) py += ((inWar() ? gy : 0) + (inBattle() && crouch ? EYE_CROUCH : EYE_STAND) - py) * Math.min(1, dt * 12);
    rig.visible = !dead && !mount;
    if (inWar()) (world.scene.fog as THREE.FogExp2).density = dead ? THREE.MathUtils.lerp(0.005, 0.0018, THREE.MathUtils.clamp((py - 20) / 70, 0, 1)) : 0.005;
    cam.position.set(px, py + (dead ? 0 : jy), pz);
    if (shake > 0.01) {
      const k = shake * shake * 0.045;
      cam.rotation.x += (Math.random() - 0.5) * k; cam.rotation.y += (Math.random() - 0.5) * k; cam.rotation.z = (Math.random() - 0.5) * k;
      shake *= Math.exp(-dt * 5);
    }
    cam.updateMatrixWorld();
    poseRig(dt);
    if (sight?.glass) {
      const pr = renderer.getPixelRatio();
      sight.glass.u.uRes.value.set(w * pr, h * pr);
      sight.glass.u.uDot.value = 2.4 * pr;
    }

    // the crosshair opens with the spread and fades as the sight comes up
    const gap = (Math.tan(spreadNow()) / Math.tan((cam.fov * D2R) / 2)) * (h / 2);
    hudEl.style.setProperty("--gap", `${(gap + 5).toFixed(1)}px`);
    hudEl.style.setProperty("--ads", adsT.toFixed(3));

    drawLens();
    const scale = (h * renderer.getPixelRatio()) / (2 * Math.tan((cam.fov * D2R) / 2));
    world.update(now, cam, scale);
    targets.fx.uTime.value = now;
    targets.fx.uScale.value = scale;
    if (drop) drop.u.uSize.value = pxSize(cam.fov);

    renderer.clear();
    renderer.render(world.scene, cam);
    renderer.clearDepth();
    renderer.render(vm, vmCam);
  }
  raf = requestAnimationFrame(frame);
  void load();

  return {
    /** where to draw the team battle's small map (null: nowhere) */
    minimap(el: HTMLCanvasElement | null) { mapCtx = el?.getContext("2d") ?? null; mapIn = 0; },
    /** choose the rifle, sight, round length and difficulty (from the armory) */
    configure(s: Setup) {
      const rifle = s.weapon !== setup.weapon, glassChanged = s.optic !== setup.optic;
      // a battleground round has no clock to run down: the round ends when it is won or lost
      setup = s.game === "battle" ? { ...s, secs: 0 } : s;
      weapon = weaponById(s.weapon);
      ev.best(readBest(s));
      if (rifle) void load();
      else if (glassChanged) fitSight();
    },
    /** Start (or Retry): sound on, mouse locked, then the countdown (on a phone, straight to the countdown) */
    start() { audio.init(); if (touch) { ev.error(null); begin(); } else lock(); },
    resume() { audio.init(); if (touch) { if (phase === "paused") setPhase(pausedFrom); } else lock(); },
    pause: pauseRound,
    /** on a phone: a thumb's drag turns the view (finer while aimed) */
    touchLook(dx: number, dy: number) {
      if (phase !== "live" && phase !== "countdown") return;
      turnView(dx, dy, TOUCH_SENS * lookSpeed * (1 - 0.3 * eInOut(adsT)));
    },
    /** on a phone: the player's sensitivity (× the default) */
    setLookSpeed(k: number) {
      lookSpeed = THREE.MathUtils.clamp(k, 0.3, 3);
    },
    /** on a phone: the fire button, held for full auto */
    trigger(on: boolean) {
      if (on) pull();
      else { firing = false; burst = 0; }
    },
    /** on a phone: the sight button toggles */
    toggleAim() { if (!reloading && (phase === "live" || phase === "countdown")) setAim(!aimOn); },
    reloadNow() { if (phase === "live") reload(); },
    /** on a phone: strafe buttons, held (-1 left, 1 right, 0 let go) */
    /** the phone's stick: x right, y back (both -1 to 1, 0 at rest) */
    stick(x: number, y: number) { padDir = x; padZ = y; },
    join,
    jump,
    grenade: throwNade,
    toggleGun,
    toggleSpeed,
    /** on a phone: the crouch button toggles */
    toggleCrouch() { if (inBattle() && phase === "live") { crouchTog = !crouchTog; syncCrouch(); hud(); } },
    /** back to the rifle on display */
    armory() {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      firing = false; aimOn = false;
      resetRifle();
      coolDown();
      solo.clear(); war.clear(); dead = false; mount = gunBy = null;
      px = 0; pz = 0; vx = 0; vz = 0; crouchTog = false; stopMoving(); // back at the bench, standing
      showBench(true);
      showFurniture(true);
      targets.drop();
      gsap.to(stance, { v: 0, duration: 0.9, ease: "power3.inOut" });
      timeLeft = 0;
      setPhase("armory");
      hud();
    },
    toggleMute,
    /** a photo shown whole as a poster target (null = plain steel) */
    setFace: (img: HTMLImageElement | null) => targets.setFace(img),
    /** for the automated checks (development only): turn the view onto a standing plate */
    aimAtTarget(zone: Zone = "body") {
      const t = targets.list.find((x) => x.state === "up");
      if (!t) return false;
      const p = (zone === "head" ? t.head : t.body).getWorldPosition(new THREE.Vector3()).sub(cam.position);
      view.yaw = Math.atan2(-p.x, -p.z);
      view.pitch = Math.atan2(p.y, Math.hypot(p.x, p.z));
      recoil.p = recoil.y = 0;
      return true;
    },
    /** for the automated checks: slow time down */
    speed(k: number) { timeScale = k; },
    /** for the automated checks: turn the view */
    look(yaw: number, pitch: number) { view.yaw = yaw; view.pitch = pitch; recoil.p = recoil.y = 0; },
    /** for the automated checks: the state of the rifle */
    debug: () => ({ adsT, ammo, view: { ...view }, up: targets.list.filter((t) => t.state === "up").map((t) => Math.round(-t.z)), reloading, reloadT, fall: { ...fall, on: fall.on }, lm, aim: { ...aim }, ads: POSE.ads.p.toArray() }),
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("pointerlockchange", onLock);
      document.removeEventListener("pointerlockerror", onLockError);
      removeEventListener("mousemove", onMove);
      removeEventListener("mousedown", onDown);
      removeEventListener("mouseup", onUp);
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("pointerdown", onDragStart);
      removeEventListener("pointermove", onDrag);
      removeEventListener("pointerup", onDragEnd);
      removeEventListener("pointercancel", onDragEnd);
      removeEventListener("contextmenu", onMenu);
      document.removeEventListener("visibilitychange", onHidden);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      gsap.killTweensOf(stance);
      clearRifle();
      tracers.forEach((t) => { t.g.dispose(); t.m.dispose(); t.h.material.dispose(); });
      glows.forEach((g) => g.m.dispose());
      smoke.forEach((p) => p.m.dispose());
      glowTex.dispose(); smokeTex.dispose(); muzzleLight.dispose();
      flash.material.dispose(); flashTex.dispose();
      rt.dispose();
      targets.dispose();
      solo.dispose(); war.dispose();
      world.dispose();
      audio.dispose();
      renderer.dispose();
    },
  };
}

export type RangeEngine = ReturnType<typeof createRange>;
