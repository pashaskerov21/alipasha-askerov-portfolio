import * as THREE from "three";
import gsap from "gsap";
import { buildWorld, BENCH } from "./world";
import { createTargets, type Target, type Zone } from "./targets";
import { loadCloud, gunPoints, solidRifle, landmarks as findLandmarks, magPoints, type Landmarks } from "./gun";
import { buildOptic, glass, lens, type Hardware, type OpticModel } from "./optics";
import { createAudio } from "./audio";
import { SOUNDS, modeById, opticById, weaponById, type AmmoId, type ModeId, type OpticId, type RoundSecs, type WeaponId } from "./weapons";

export type Phase = "loading" | "armory" | "countdown" | "live" | "paused" | "over";
export type Hud = {
  ammo: number; mag: number; score: number; streak: number; mult: number; reloading: boolean; aim: boolean;
  /** seconds left in a timed round; the stopwatch in a clear round */
  time: number;
  /** plates hit, of them the head plates, plates stood up so far, and plates still standing */
  hits: number; heads: number; shown: number; left: number;
  infinite: boolean;
};
export type Hit = { id: number; points: number; head: boolean; dist: number; mult: number };
export type Result = {
  score: number; shots: number; hits: number; heads: number; accuracy: number; headRate: number;
  bestStreak: number; longest: number; shown: number; best: number; isBest: boolean;
  /** the fun round: how long it took (s); `best` is then the best time */
  clear: boolean; time: number;
};
export type Events = {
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
export type Setup = { weapon: WeaponId; optic: OpticId; secs: RoundSecs; mode: ModeId; ammo: AmmoId };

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
const isClear = (s: Setup) => s.secs < 0;
const isInfinite = (s: Setup) => s.ammo === "infinite";
// the best score (timed rounds) or the best time (clear); infinite ammo keeps its own
const bestKey = (s: Setup) => `range:${isClear(s) ? "time" : "best"}:${s.weapon}:${isClear(s) ? "" : s.secs + ":"}${s.mode}${isInfinite(s) ? ":inf" : ""}`;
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
export function createRange(canvas: HTMLCanvasElement, hudEl: HTMLElement, ev: Events, touch = false) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 1.75));
  renderer.autoClear = false;

  const world = buildWorld(touch);
  const BG = world.scene.background as THREE.Color;
  const cam = new THREE.PerspectiveCamera(HIP_FOV, 1, 0.05, 400);
  cam.position.set(0, 1.6, 0);
  cam.rotation.order = "YXZ";
  const targets = createTargets(world.scene, touch);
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
  let top = { muzzleZ: -0.47, boreY: 0.05, topY: 0.08 };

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

  // tracers: short orange streaks from the muzzle to where the round lands
  const tracers = Array.from({ length: 6 }, () => {
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(6), 3));
    const m = new THREE.LineBasicMaterial({ color: 0xff7a33, transparent: true, opacity: 0, fog: false });
    const l = new THREE.Line(g, m);
    l.frustumCulled = false;
    world.scene.add(l);
    return { l, m, g, t: 1 };
  });
  let tracerNext = 0;

  // ───── state ─────
  let phase: Phase = "loading";
  let setup: Setup = { weapon: "ak74", optic: "iron", secs: 60, mode: "medium", ammo: "limited" };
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
  const stats = { shots: 0, hits: 0, heads: 0, bestStreak: 0, longest: 0, shown: 0 };
  let hitId = 0;
  let endAt = -1; // the fun round: when the result comes up, once the last plate is down

  const setPhase = (p: Phase) => { phase = p; ev.phase(p); };
  const hud = () => ev.hud({
    ammo, mag: weapon.mag, score, streak, mult: mult(streak), reloading, aim: aimOn,
    time: isClear(setup) ? played : timeLeft,
    hits: stats.hits, heads: stats.heads, shown: stats.shown, left: targets.up(),
    infinite: isInfinite(setup),
  });
  const optic = () => opticById(setup.optic);

  // ───── the rifle ─────
  async function load() {
    const model = weapon.model;
    setPhase("loading");
    try {
      audio.use({ ...SOUNDS, ...weapon.sounds }, weapon.voice);
      const cloud = await loadCloud(model, touch ? POINTS_PHONE : POINTS, weapon.length, ev.load, weapon.magBox, weapon.scope ? new RegExp(weapon.scope.meshes) : undefined);
      if (disposed) return;
      clearRifle();
      lm = findLandmarks(cloud, weapon.rearSight);
      gun = gunPoints(cloud);
      top = { muzzleZ: cloud.muzzleZ, boreY: cloud.boreY, topY: cloud.topY };
      gun.u.uPivot.value.copy(lm.pivot);
      flash.position.set(lm.cx, cloud.boreY, cloud.muzzleZ - 0.05);
      rig.add(gun.points);
      ownScope = cloud.scope ?? null;
      solid = solidRifle(cloud.solid, gun.u);
      rig.add(solid.group);
      showView();
      drop = magPoints(cloud, lm);
      world.scene.add(drop.points);
      fitSight();
      resize();
      gsap.to(gun.u.uAssemble, { value: 1, duration: 2.6, ease: "power2.out" });
      if (sight) gsap.fromTo(sight.model.body.u.uAssemble, { value: 0 }, { value: 1, duration: 2.6, ease: "power2.out" });
      ev.load(1);
      setPhase("armory");
    } catch {
      ev.error("The rifle could not be loaded. Reload the page to try again.");
    }
  }

  /** a new rifle: the old one's points, sights and magazine go */
  function clearRifle() {
    if (gun) { gsap.killTweensOf(gun.u.uAssemble); rig.remove(gun.points); gun.dispose(); gun = null; }
    if (solid) { rig.remove(solid.group); solid.dispose(); solid = null; }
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
    } else { p.set(lm.cx, top.topY + 0.02, 0.1); aim.eye = 0.3; aim.fov = VM_FOV; }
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

    const sp = spreadNow(), r = Math.sqrt(Math.random()) * sp, a = Math.random() * Math.PI * 2;
    dir.set(Math.cos(a) * r, Math.sin(a) * r, -1).normalize().applyQuaternion(cam.quaternion);
    ray.set(cam.position, dir);
    ray.far = 400;
    const hits = ray.intersectObjects([...targets.live(), world.floor, world.berm], false);
    const first = hits[0];
    to.copy(first ? first.point : from.copy(cam.position).addScaledVector(dir, 200));
    if (first?.object.userData.target) register(first.object.userData.target as Target, first.object.userData.zone as Zone, first.point);
    else { if (first) targets.puff(first.point, now); streak = 0; }

    // tracer from roughly where the muzzle is
    right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const a2 = adsT > 0.5;
    from.copy(cam.position).addScaledVector(right, a2 ? 0 : 0.17).addScaledVector(up, a2 ? -0.09 : -0.13).addScaledVector(cam.getWorldDirection(dir), 0.7);
    const tr = tracers[tracerNext];
    tracerNext = (tracerNext + 1) % tracers.length;
    const arr = tr.g.attributes.position.array as Float32Array;
    arr.set([from.x, from.y, from.z, to.x, to.y, to.z]);
    tr.g.attributes.position.needsUpdate = true;
    tr.t = 0;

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

  // ───── the reload ─────
  // A tactical reload (a round still chambered) ends with 30 + 1; from empty, the bolt is racked.
  // Timeline (s, at the AK's pace): tilt · press the catch · rock the magazine forward and out · it
  // drops · the new one comes up, hooks on at the front, rocks back and clicks home · (from empty:
  // the charging handle back and let go) · back to the shoulder.
  const T_TAC = 2.2, T_EMPTY = 2.75;

  function reload() {
    // a full magazine (and one up the spout, or not) is not worth changing
    if (reloading || ammo >= weapon.mag || !gun || isInfinite(setup)) return;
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
      ammo = reloadEmpty ? weapon.mag : weapon.mag + 1;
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
      const overBench = Math.abs(V.x) < BENCH.halfW && V.z > BENCH.z0 && V.z < BENCH.z1;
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
    Object.assign(stats, { shots: 0, hits: 0, heads: 0, bestStreak: 0, longest: 0, shown: 0 });
    ammo = weapon.mag; aimOn = false; adsT = 0; wasAiming = false;
    resetRifle();
    view.yaw = 0; view.pitch = 0; recoil.p = recoil.y = 0;
    turn.identity(); spin.x = spin.y = 0; idleT = 99; // back in the armory the rifle sits as built
    timeLeft = Math.max(0, setup.secs); played = 0; endAt = -1; countLeft = 3; lastCount = 4; spawnIn = 0.4;
    targets.reset();
    gsap.to(stance, { v: 1, duration: 0.9, ease: "power3.inOut" });
    setPhase("countdown");
    hud();
  }

  function over() {
    firing = false; aimOn = false;
    resetRifle();
    targets.drop();
    audio.end();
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
    view.yaw = THREE.MathUtils.clamp(view.yaw, -1.05, 1.05);
    view.pitch = THREE.MathUtils.clamp(view.pitch, -0.4, 0.45);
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
    setPhase("paused");
    hud();
  };
  const setAim = (on: boolean) => {
    if (on === aimOn) return;
    aimOn = on;
    if (on) { aimDownAt = now; audio.aimIn(setup.optic !== "iron"); nudge(0, -0.015, 0.12); }
    else audio.aimOut();
    hud();
  };
  const pull = () => {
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
    if (e.code === "KeyR" && phase === "live") reload();
    if (e.code === "KeyM") toggleMute();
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
      spawn(dt);
      timeEmit -= dt;
      if (timeEmit <= 0) { timeEmit = 0.1; hud(); }
      if (setup.secs > 0 && timeLeft <= 0) over();
      else if (endAt >= 0 && now >= endAt) over();
    }

    if (running) {
      // full auto while the trigger is held
      const interval = 60 / weapon.rpm;
      if (firing && phase === "live" && !reloading && ammo > 0) {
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
      for (const tr of tracers) { tr.t += dt; tr.m.opacity = Math.max(0, 0.55 * (1 - tr.t / 0.08)); }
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
    /** choose the rifle, sight, round length and difficulty (from the armory) */
    configure(s: Setup) {
      const rifle = s.weapon !== setup.weapon, glassChanged = s.optic !== setup.optic;
      setup = s;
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
    /** back to the rifle on display */
    armory() {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      firing = false; aimOn = false;
      resetRifle();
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
      canvas.removeEventListener("pointerdown", onDragStart);
      removeEventListener("pointermove", onDrag);
      removeEventListener("pointerup", onDragEnd);
      removeEventListener("pointercancel", onDragEnd);
      removeEventListener("contextmenu", onMenu);
      document.removeEventListener("visibilitychange", onHidden);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      gsap.killTweensOf(stance);
      clearRifle();
      tracers.forEach((t) => { t.g.dispose(); t.m.dispose(); });
      flash.material.dispose(); flashTex.dispose();
      rt.dispose();
      targets.dispose();
      world.dispose();
      audio.dispose();
      renderer.dispose();
    },
  };
}

export type RangeEngine = ReturnType<typeof createRange>;
