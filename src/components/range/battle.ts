import * as THREE from "three";
import { sideX } from "./world";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Battleground: the foes. A pool of soldiers runs out of the far end of the range at the shooter and fires back.
 * Every round, either way, takes DAMAGE: the shooter has PLAYER_HP, a foe ENEMY_HP, so one round drops a foe and
 * ten rounds drop the shooter. The foes never take cover and never stop: they close in fast, sway, and fire in bursts.
 *
 * The first mode is 1 vs N: you against `total` foes, `alive` of them on the field at once (the rest come as the field thins).
 */

export type Aim = "rookie" | "veteran" | "elite";
/** 1 vs `total`; `alive` is how many are on the field at once; `aim` how well they shoot */
export type BattleSetup = { total: number; alive: number; aim: Aim; /** a team battle: `total` a side, you one of yours */ war?: boolean; /** a team battle: your side's size, you one of it (`total` is theirs) */ mine?: number; /** a team battle you start as the commander: out of the fight, with a free camera, until you join it */ watch?: boolean };

export const PLAYER_HP = 100;
export const ENEMY_HP = 10;
export const DAMAGE = 10;
/** what a foe's round takes off you */
export const PLAYER_HIT = 5;
/** a team battle: everyone, you too, has this much health; a round takes DAMAGE, a head shot twice that */
export const WAR_HP = 100;
/** health back for a foe dropped: a body shot, a head shot */
export const HEAL_BODY = 4;
export const HEAL_HEAD = 8;
/** the shooter strafes this far either way (m); standing and crouching eye heights (m) */
export const PLAYER_X = 5.3;
/** how far forward (negative z, stopping just behind the walls) and back the shooter may walk */
export const PLAYER_Z_MIN = -1.3;
export const PLAYER_Z_MAX = 3;
export const EYE_STAND = 1.6;
export const EYE_CROUCH = 0.85;
/** things that stop rounds, from either side: three low walls in a row (the firing bench is taken away). Footprint (centre, across, deep) and height (m) */
const WALLS = [
  { x: -4, z: -2.2, w: 3, d: 0.45, h: 1.15 },
  { x: 0, z: -2.2, w: 3, d: 0.45, h: 1.15 },
  { x: 4, z: -2.2, w: 3, d: 0.45, h: 1.15 },
];
const BLOCKERS = WALLS;
export const COUNTS = [25, 50, 75] as const;
export const ALIVES = [8, 12, 18] as const;
/** team battle: each side's size (you one of yours) */
export const WAR_SIZES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
/**
 * How the foes fight. `hit` scales the chance that a round aimed at you lands, `rate` how soon they fire again,
 * `speed` how fast they run, `rush` the share that charge you down to a few metres.
 */
export const AIMS: { id: Aim; label: string; note: string; hit: number; rate: number; speed: number; rush: number }[] = [
  { id: "rookie", label: "Rookie", note: "Wild shots, slower to fire again", hit: 0.55, rate: 0.9, speed: 0.9, rush: 0.3 },
  { id: "veteran", label: "Veteran", note: "Steady fire, they charge you", hit: 1, rate: 1.1, speed: 1, rush: 0.45 },
  { id: "elite", label: "Elite", note: "Deadly aim, fast and relentless", hit: 1.8, rate: 1.35, speed: 1.2, rush: 0.6 },
];
export const aimById = (id: Aim) => AIMS.find((a) => a.id === id)!;

/** the steel's burst of particles (from the targets): the foes break up the same way */
export type Burst = (count: number, now: number, place: (i: number, out: THREE.Vector3) => number, push: (start: THREE.Vector3, out: THREE.Vector3) => void) => void;
export type Hooks = {
  /** a foe fired from `dist` metres away */
  shot: (dist: number, ally?: boolean) => void;
  /** a round landed on the shooter: `dmg` of health, fired from `from` */
  hurt: (dmg: number, from: THREE.Vector3) => void;
  /** a round went past close by */
  whiz: () => void;
  /** a foe's round struck cover, here */
  block: (at: THREE.Vector3) => void;
};

export type Enemy = {
  root: THREE.Group;
  head: THREE.Mesh;
  torso: THREE.Mesh;
  /** the limbs that swing as it runs, and the arms and rifle that kick when it fires */
  legL: THREE.Group; legR: THREE.Group; aimG: THREE.Group;
  /** what a round can hit: head, torso, legs */
  hits: THREE.Mesh[];
  flash: THREE.Sprite;
  alive: boolean;
  hp: number;
  x: number; z: number; dist: number;
  /** how close it wants to get (m), how fast it runs (m/s) */
  stop: number; speed: number;
  /** its side-to-side sway: half-width (m), speed (rad/s), phase */
  amp: number; w: number; ph: number;
  t: number;
  fireIn: number; burstLeft: number; flashT: number; kick: number;
  /** rounds left in its magazine, and the seconds left of the reload it is in (0: not reloading) */
  mag: number; reload: number;
  /** the team battle: which side (0 yours, 1 theirs), who it is shooting at, and when it looks again */
  team: number; tgt: Enemy | null; tp: boolean; reT: number;
  /** its way of moving for now (an index into the team battle's list) and the seconds left of it */
  mv: number; mvT: number;
  /** the team battle: until this moment of the round it has heard you and knows where you are */
  heard: number;
};

const POOL = 24; // the most that can stand at once (more than the largest of ALIVES)
const TRACER_SPEED = 230, TRACER_TAIL = 7; // m/s as drawn · m of streak behind the head
const SPAWN_NEAR = 38, SPAWN_FAR = 72;
const FOE_MAG = 30; // a foe's magazine when ammo is limited: it fires 30, then changes it
const FOE_RELOAD = 2.6; // seconds, at the aim's base rate
const MIN_DIST = 8; // never closer than this to the shooter (m)
const MAX_ANGLE = 0.96; // stays within ~55° of straight ahead of the shooter, where they can look
const MUZZLE = new THREE.Vector3(0.06, 1.2, 1.0); // the rifle's tip, in the soldier's frame

function flashTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,240,210,1)"); g.addColorStop(0.25, "rgba(255,110,40,0.75)"); g.addColorStop(1, "rgba(255,60,0,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type Palette = { armor: number; plate: number; gear: number; accent: number };
const PALETTE: Palette[] = [
  // team 0, your side: slate armour, bone accents
  { armor: 0x28343a, plate: 0x3d4f58, gear: 0x151b1e, accent: 0xe8e6e1 },
  // team 1, theirs: charcoal armour, signal-red accents
  { armor: 0x1d1d1a, plate: 0x30302b, gear: 0x10100e, accent: 0xff3b24 },
];

/**
 * One soldier's body as four merged pieces (head, torso, a leg, the arms and rifle): all the plates, pouches, pads and
 * straps are in the geometry, coloured per vertex, so the detail costs vertices and not draw calls.
 */
function soldierGeometry(p: Palette) {
  /** a box (w, h, d) centred at (x, y, z), tipped by rx, in colour `c` */
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, rx = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    return paint(g.translate(x, y, z), c);
  };
  const paint = (g0: THREE.BufferGeometry, c: number) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    g.deleteAttribute("uv"); g.deleteAttribute("normal");
    const col = new THREE.Color(c), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const merge = (list: THREE.BufferGeometry[], dy = 0) => { const g = mergeGeometries(list)!; return dy ? g.translate(0, dy, 0) : g; };
  const { armor, plate, gear, accent } = p;

  // a leg, from the hip down: thigh, knee pad, shin, boot
  const leg = merge([
    box(0.16, 0.44, 0.18, 0, -0.22, 0, armor),
    box(0.14, 0.1, 0.07, 0, -0.45, 0.1, plate),
    box(0.13, 0.3, 0.15, 0, -0.62, 0, armor),
    box(0.15, 0.1, 0.28, 0, -0.79, 0.05, gear),
  ]);
  // the torso (about its centre, y 1.14): vest and front plate, belly, belt, pouches, shoulder pads, neck, pack and aerial, the chest light
  const torso = merge([
    box(0.5, 0.46, 0.3, 0, 1.2, 0, armor),
    box(0.36, 0.34, 0.05, 0, 1.22, 0.16, plate),
    box(0.4, 0.18, 0.26, 0, 0.93, 0, armor),
    box(0.44, 0.06, 0.28, 0, 0.84, 0, gear),
    box(0.09, 0.11, 0.06, -0.15, 0.9, 0.16, gear), box(0.09, 0.11, 0.06, 0.15, 0.9, 0.16, gear), box(0.1, 0.07, 0.05, 0, 0.9, 0.15, plate),
    box(0.15, 0.09, 0.22, -0.31, 1.42, 0, plate), box(0.15, 0.09, 0.22, 0.31, 1.42, 0, plate),
    box(0.05, 0.02, 0.2, -0.31, 1.47, 0, accent), box(0.05, 0.02, 0.2, 0.31, 1.47, 0, accent),
    box(0.09, 0.08, 0.09, 0, 1.46, 0, gear),
    box(0.36, 0.44, 0.16, 0, 1.15, -0.23, gear), box(0.015, 0.3, 0.015, 0.12, 1.5, -0.25, gear),
    box(0.2, 0.035, 0.02, 0, 1.3, 0.19, accent),
  ], -1.14);
  // the head: face, helmet with a brim and a mount, the visor
  const helmet = new THREE.IcosahedronGeometry(0.15, 1).scale(1, 0.85, 1.1).translate(0, 1.66, -0.005);
  const head = merge([
    paint(new THREE.IcosahedronGeometry(0.115, 1).translate(0, 1.6, 0.01), gear),
    paint(helmet, armor),
    box(0.22, 0.03, 0.08, 0, 1.72, 0.1, plate),
    box(0.07, 0.05, 0.06, 0, 1.76, 0.13, gear),
    box(0.2, 0.05, 0.04, 0, 1.6, 0.115, accent),
    box(0.1, 0.07, 0.06, 0, 1.53, 0.09, gear),
  ]);
  // the arms and the rifle, about the shoulder (0, 1.2, 0.12): both arms, hands, receiver, barrel, handguard, stock, magazine, optic
  const aim = merge([
    box(0.1, 0.1, 0.26, 0.2, -0.02, 0.08, armor), box(0.09, 0.09, 0.24, 0.16, 0, 0.3, armor), box(0.08, 0.08, 0.08, 0.09, 0, 0.43, gear),
    box(0.1, 0.1, 0.26, -0.2, -0.03, 0.1, armor), box(0.09, 0.09, 0.3, -0.12, -0.03, 0.36, armor), box(0.08, 0.08, 0.08, 0, -0.03, 0.54, gear),
    box(0.07, 0.11, 0.42, 0.06, 0, 0.3, gear), box(0.03, 0.03, 0.4, 0.06, 0.015, 0.68, gear), box(0.08, 0.08, 0.26, 0.06, -0.005, 0.52, plate),
    box(0.06, 0.11, 0.22, 0.06, -0.015, 0.02, gear), box(0.06, 0.2, 0.08, 0.06, -0.14, 0.3, gear, 0.25),
    box(0.05, 0.07, 0.12, 0.06, 0.09, 0.32, gear), box(0.02, 0.02, 0.02, 0.06, 0.1, 0.39, accent),
    box(0.05, 0.05, 0.07, 0.06, 0.015, 0.9, gear),
  ], 0);
  return { leg, torso, head, aim };
}

/** the soldiers' drawing, shared by the 1-vs-N battleground and the team battle: team 1 is red, team 0 (your side) is bone */
export function createKit(scene: THREE.Scene) {
  const flashTex = flashTexture();
  // solid colour for the cover walls, and the soldiers' own: vertex-coloured plates, light edges
  const fillMat = new THREE.MeshBasicMaterial({ color: 0x1b1b18 });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xe8e6e1, transparent: true, opacity: 0.8 });
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff3b24 });
  const bodyMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const bodyEdge = new THREE.LineBasicMaterial({ color: 0xe8e6e1, transparent: true, opacity: 0.5 });
  const flashMat = new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const sets = PALETTE.map((p) => {
    const g = soldierGeometry(p);
    return { ...g, edges: { leg: new THREE.EdgesGeometry(g.leg, 28), torso: new THREE.EdgesGeometry(g.torso, 28), head: new THREE.EdgesGeometry(g.head, 28), aim: new THREE.EdgesGeometry(g.aim, 28) } };
  });
  const edges = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();
  const edgesOf = (g: THREE.BufferGeometry) => { let e = edges.get(g); if (!e) { e = new THREE.EdgesGeometry(g, 25); edges.set(g, e); } return e; };
  /** a vertex-coloured mesh with its outline */
  const piece = (geo: THREE.BufferGeometry, edge: THREE.BufferGeometry, parent: THREE.Object3D, y = 0) => {
    const m = new THREE.Mesh(geo, bodyMat);
    m.position.y = y;
    m.add(new THREE.LineSegments(edge, bodyEdge));
    parent.add(m);
    return m;
  };

  /** `detached`: left out of the scene, for a caller that draws the soldiers itself (the team battle, instanced) */
  function makeSoldier(team = 1, detached = false): Enemy {
    const set = sets[team === 0 ? 0 : 1];
    const root = new THREE.Group();
    root.visible = false;
    // legs hang from the hips, so they can swing
    const legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.set(-0.11, 0.84, 0); legR.position.set(0.11, 0.84, 0);
    root.add(legL, legR);
    const legMeshL = piece(set.leg, set.edges.leg, legL), legMeshR = piece(set.leg, set.edges.leg, legR);
    const torso = piece(set.torso, set.edges.torso, root, 1.14);
    const head = piece(set.head, set.edges.head, root);
    // the arms and the rifle, levelled at the shooter
    const aimG = new THREE.Group();
    aimG.position.set(0, 1.2, 0.12);
    root.add(aimG);
    piece(set.aim, set.edges.aim, aimG);
    const flash = new THREE.Sprite(flashMat);
    flash.position.copy(MUZZLE).add(new THREE.Vector3(0, 0, 0.06));
    flash.visible = false;
    root.add(flash);
    if (!detached) scene.add(root);
    const hits = [head, torso, legMeshL, legMeshR];
    const e: Enemy = { root, head, torso, legL, legR, aimG, hits, flash, alive: false, hp: 0, x: 0, z: -60, dist: 60, stop: 15, speed: 5, amp: 1, w: 1, ph: 0, t: 0, fireIn: 1, burstLeft: 0, flashT: 0, kick: 0, mag: FOE_MAG, reload: 0, team, tgt: null, tp: false, reT: 0, mv: 8, mvT: 0, heard: 0 };
    head.userData = { enemy: e, zone: "head" };
    for (const m of hits) if (m !== head) m.userData = { enemy: e, zone: "body" };
    return e;
  }
  const dispose = () => {
    edges.forEach((g) => g.dispose());
    for (const s of sets) { [s.leg, s.torso, s.head, s.aim, ...Object.values(s.edges)].forEach((g) => g.dispose()); }
    [fillMat, edgeMat, redMat, bodyMat, bodyEdge, flashMat, flashTex].forEach((d) => d.dispose());
  };
  return { fillMat, edgeMat, redMat, flashMat, bodyMat, bodyEdge, sets, edgesOf, makeSoldier, dispose };
}

export function createBattle(scene: THREE.Scene, touch: boolean, burst: Burst, burstSeg: number) {
  const kit = createKit(scene);
  const { fillMat, edgeMat, redMat, edgesOf } = kit;
  const makeSoldier = () => kit.makeSoldier(1);
  const list: Enemy[] = Array.from({ length: POOL }, makeSoldier);

  // the low walls: shown only in a battleground round
  const cover = new THREE.Group();
  cover.visible = false;
  const wallGeos = WALLS.map((b) => new THREE.BoxGeometry(b.w, b.h, b.d));
  WALLS.forEach((b, i) => {
    const m = new THREE.Mesh(wallGeos[i], fillMat);
    m.position.set(b.x, b.h / 2, b.z);
    m.add(new THREE.LineSegments(edgesOf(wallGeos[i]), edgeMat));
    // a red stripe along the top edge: easy to read in the dark
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.02, 0.05, b.d + 0.02), redMat);
    stripe.position.y = b.h / 2 - 0.03;
    m.add(stripe);
    cover.add(m);
  });
  scene.add(cover);

  /**
   * How far along a ray (from `o` along unit `d`, up to `max` m) it first meets cover, or null. A round passes over
   * a wall if it is higher than the wall there, and is stopped if it is lower or drops onto the top.
   */
  function blockRay(o: THREE.Vector3, d: THREE.Vector3, max: number): number | null {
    let best: number | null = null;
    for (const b of BLOCKERS) {
      let t0 = 0, t1 = max;
      const lo = [b.x - b.w / 2, b.z - b.d / 2], hi = [b.x + b.w / 2, b.z + b.d / 2], po = [o.x, o.z], pd = [d.x, d.z];
      let miss = false;
      for (let k = 0; k < 2; k++) {
        if (Math.abs(pd[k]) < 1e-9) { if (po[k] < lo[k] || po[k] > hi[k]) miss = true; continue; }
        let a = (lo[k] - po[k]) / pd[k], c = (hi[k] - po[k]) / pd[k];
        if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c);
      }
      if (miss || t0 > t1) continue;
      const y0 = o.y + d.y * t0, y1 = o.y + d.y * t1;
      let t: number | null = null;
      if (y0 < b.h) t = t0;
      else if (y1 < b.h) t = t0 + ((y0 - b.h) / (y0 - y1)) * (t1 - t0);
      if (t !== null && (best === null || t < best)) best = t;
    }
    return best;
  }

  // the foes' tracers: red streaks that fly at the shooter (slowly enough to see them coming)
  const tracerGeo = (() => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.fill(p.getY(i) > 0 ? 2.2 : 0, i * 3, i * 3 + 3);
    return g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  })();
  const tracerMat = new THREE.MeshBasicMaterial({ color: 0xff3a2a, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const tracers = Array.from({ length: touch ? 36 : 56 }, () => {
    const l = new THREE.Mesh(tracerGeo, tracerMat);
    l.frustumCulled = false; l.visible = false;
    scene.add(l);
    return { l, o: new THREE.Vector3(), d: new THREE.Vector3(), len: 0, t: 0, on: false };
  });
  let tracerNext = 0;
  /** rounds in the air that reach the shooter: when, from where, and whether they land (else they snap past) */
  const pending: { at: number; from: THREE.Vector3; hit: boolean }[] = [];

  // the field
  /** ammo limited: the foes run dry and change magazines too */
  let limited = false;
  let cfg: BattleSetup = { total: 50, alive: 12, aim: "veteran" };
  let spawned = 0, alive = 0, kills = 0, spawnIn = 0;
  const yAxis = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3(), aimAt = new THREE.Vector3(), muzzle = new THREE.Vector3(), dir = new THREE.Vector3();

  function spawnOne() {
    const e = list.find((x) => !x.alive);
    if (!e) return;
    const a = aimById(cfg.aim);
    const z = -(SPAWN_NEAR + Math.random() * (SPAWN_FAR - SPAWN_NEAR));
    const lim = Math.min(sideX(z) - 2, Math.tan(0.7) * -z);
    e.x = (Math.random() * 2 - 1) * lim; e.z = z;
    e.alive = true; e.hp = ENEMY_HP; e.t = Math.random() * 6; e.kick = 0;
    // many charge the shooter down to 10-12 m, the rest run to a firing line and hold there, swaying
    const rusher = Math.random() < a.rush;
    e.stop = rusher ? 10 + Math.random() * 2 : 12 + Math.random() * 12;
    e.speed = (rusher ? 5.6 + Math.random() * 1.8 : 4.4 + Math.random() * 2) * a.speed;
    e.amp = 1.4 + Math.random() * 2.2; e.w = 1 + Math.random() * 1.5; e.ph = Math.random() * Math.PI * 2;
    e.fireIn = 1.2 + Math.random() * 1.6; e.burstLeft = 0; e.flashT = 0;
    e.mag = Math.round(FOE_MAG * (0.6 + Math.random() * 0.4)); e.reload = 0;
    e.flash.visible = false;
    e.root.visible = true;
    e.root.position.set(e.x, 0, e.z);
    e.root.rotation.y = Math.atan2(-e.x, -e.z);
    spawned++; alive++;
  }

  function fire(e: Enemy, now: number, eye: THREE.Vector3, hooks: Hooks, moving: number) {
    const aim = aimById(cfg.aim);
    e.root.updateMatrixWorld(true);
    muzzle.copy(MUZZLE);
    e.root.localToWorld(muzzle);
    // the chance it lands: a few percent from afar, climbing fast as it closes (rounds that miss snap past).
    // A shooter on the move is harder to hit (up to half), and a crouched one a little harder still.
    const crouched = eye.y < 1.2 ? 0.85 : 1;
    const p = Math.min(0.55, (0.035 + 0.24 * Math.exp(-e.dist / 18)) * aim.hit * (1 - 0.6 * Math.min(1, moving)) * crouched);
    let hit = Math.random() < p;
    aimAt.copy(eye); aimAt.y -= 0.18;
    let close = false;
    if (!hit) {
      // a near miss: wide of the shooter, a little high or low
      const side = (0.4 + Math.random() * 2.2) * (Math.random() < 0.5 ? -1 : 1);
      dir.set(-e.z, 0, e.x).normalize(); // sideways across the line of fire
      aimAt.addScaledVector(dir, side);
      aimAt.y += (Math.random() - 0.4) * 1.4;
      close = Math.abs(side) < 1.5;
    }
    dir.copy(aimAt).sub(muzzle);
    let len = dir.length();
    dir.divideScalar(len);
    const travel = len;
    // cover on the way: the round stops there (a wall or the bench), whether it was aimed to hit or not
    const wall = blockRay(muzzle, dir, len + 30);
    if (wall !== null && (wall < len || !hit)) {
      len = wall; hit = false; close = false;
      tv.copy(muzzle).addScaledVector(dir, wall);
      hooks.block(tv);
    } else if (!hit) len += 30; // a miss flies on past
    const tr = tracers[tracerNext];
    tracerNext = (tracerNext + 1) % tracers.length;
    tr.o.copy(muzzle); tr.d.copy(dir); tr.len = len; tr.t = 0; tr.on = true;
    tr.l.quaternion.setFromUnitVectors(yAxis, dir);
    tr.l.position.copy(muzzle); tr.l.scale.setScalar(0.0001);
    tr.l.visible = true;
    if (hit || close) pending.push({ at: now + travel / TRACER_SPEED, from: e.root.position.clone(), hit });
    e.flash.visible = true; e.flashT = 0.06; e.kick = 1;
    e.flash.scale.setScalar(0.45 + e.dist * 0.012);
    hooks.shot(e.dist);
  }

  function step(e: Enemy, dt: number, now: number, eye: THREE.Vector3, hooks: Hooks, moving: number) {
    const aim = aimById(cfg.aim);
    e.t += dt;
    let dx = eye.x - e.x, dz = eye.z - e.z;
    let dist = Math.hypot(dx, dz) || 1;
    const advancing = dist > e.stop;
    if (advancing) { e.x += (dx / dist) * e.speed * dt; e.z += (dz / dist) * e.speed * dt; }
    // sway across the line of fire: small while running, wide once it holds
    const lat = e.amp * e.w * Math.cos(e.ph + e.t * e.w) * (advancing ? 0.35 : 1);
    dx = eye.x - e.x; dz = eye.z - e.z; dist = Math.hypot(dx, dz) || 1;
    e.x += (-dz / dist) * lat * dt; e.z += (dx / dist) * lat * dt;
    // keep to the range's lanes, in front of the shooter, and no closer than MIN_DIST (the shooter may move: all of it is measured from them)
    e.z = Math.min(e.z, eye.z - 6);
    const wall = sideX(e.z) - 1.3, ang = Math.tan(MAX_ANGLE) * (eye.z - e.z);
    e.x = Math.max(eye.x - ang, Math.min(eye.x + ang, e.x));
    e.x = Math.max(-wall, Math.min(wall, e.x));
    let near = Math.hypot(e.x - eye.x, e.z - eye.z) || 1;
    if (near < MIN_DIST) { e.x = eye.x + ((e.x - eye.x) * MIN_DIST) / near; e.z = Math.min(eye.z - 6, eye.z + ((e.z - eye.z) * MIN_DIST) / near); near = MIN_DIST; }
    e.dist = near;

    // the run: legs swing, the body bobs; held, it only shifts its weight
    const stride = e.t * e.speed * 1.9;
    const swing = advancing ? Math.sin(stride) * 0.8 : Math.sin(e.t * 1.7) * 0.06;
    e.legL.rotation.x = swing; e.legR.rotation.x = -swing;
    e.root.position.set(e.x, advancing ? Math.abs(Math.cos(stride)) * 0.06 : 0, e.z);
    e.root.rotation.y = Math.atan2(-(e.x - eye.x), -(e.z - eye.z));
    e.torso.rotation.z = advancing ? Math.sin(stride) * 0.05 : 0;
    // the rifle kicks back when it fires
    e.kick *= Math.exp(-dt * 16);
    // changing a magazine: the rifle drops from the shoulder
    e.aimG.rotation.x = -e.kick * 0.1 + 0.9 * Math.min(1, e.reload * 6);
    e.aimG.position.z = 0.12 - e.kick * 0.05;
    e.root.updateMatrixWorld(true);

    // fire in bursts, run and gun: never takes cover, never stops
    e.fireIn -= dt;
    if (e.reload > 0) { e.reload -= dt; if (e.reload <= 0) { e.reload = 0; e.mag = FOE_MAG; e.fireIn = 0.25 + Math.random() * 0.5; } }
    else if (e.fireIn <= 0 && e.dist < 110) {
      fire(e, now, eye, hooks, moving);
      e.burstLeft -= 1;
      if (limited && --e.mag <= 0) { e.reload = (FOE_RELOAD + Math.random() * 0.9) / aim.rate; e.burstLeft = 0; }
      else
      if (e.burstLeft > 0) e.fireIn = (0.08 + Math.random() * 0.05) / aim.rate;
      else { e.burstLeft = 3 + Math.floor(Math.random() * 4); e.fireIn = (0.7 + Math.random() * 1.3) / aim.rate; }
    }
    if (e.flashT > 0) { e.flashT -= dt; if (e.flashT <= 0) e.flash.visible = false; }
  }

  const reset = () => {
    pending.length = 0;
    for (const e of list) { e.alive = false; e.root.visible = false; e.flash.visible = false; }
    for (const t of tracers) { t.on = false; t.l.visible = false; }
    cover.visible = false;
  };

  return {
    /** a new round: nobody on the field, the first foes about to come */
    begin(s: BattleSetup, limitedAmmo = false) {
      cfg = s;
      limited = limitedAmmo;
      spawned = 0; alive = 0; kills = 0; spawnIn = 0.3;
      reset();
      cover.visible = true;
    },
    blockRay,
    /** nothing on the field (back in the armory) */
    clear: reset,
    /** `moving` is how fast the shooter is strafing, 0 (still) to 1 (full speed) */
    update(dt: number, now: number, eye: THREE.Vector3, hooks: Hooks, moving = 0) {
      spawnIn -= dt;
      if (spawnIn <= 0 && spawned < cfg.total && alive < cfg.alive) { spawnOne(); spawnIn = 0.12 + Math.random() * 0.4; }
      for (const e of list) if (e.alive) step(e, dt, now, eye, hooks, moving);

      for (const t of tracers) {
        if (!t.on) continue;
        t.t += dt;
        const travel = TRACER_SPEED * t.t, head = Math.min(travel, t.len), tail = Math.max(0, travel - TRACER_TAIL);
        if (tail >= t.len) { t.on = false; t.l.visible = false; continue; }
        tv.copy(t.o).addScaledVector(t.d, (head + tail) / 2);
        const r = 0.006 + eye.distanceTo(tv) * 0.0009;
        t.l.position.copy(tv);
        t.l.scale.set(r, Math.max(head - tail, 0.01), r);
      }
      // rounds that reach the shooter
      for (let i = pending.length - 1; i >= 0; i--) {
        // (a hit can end the round and clear this list: look again each time)
        if (!pending[i] || pending[i].at > now) continue;
        const [p] = pending.splice(i, 1);
        if (p.hit) hooks.hurt(PLAYER_HIT, p.from); else hooks.whiz();
      }
    },
    /** what a round can hit: the live foes' heads, torsos and legs */
    live(): THREE.Object3D[] {
      return list.filter((e) => e.alive).flatMap((e) => e.hits);
    },
    /** a round lands on a foe: `DAMAGE` off its health; true if that dropped it */
    damage(e: Enemy, zone: "head" | "body", dirIn: THREE.Vector3, now: number): boolean {
      e.hp -= DAMAGE;
      if (e.hp > 0) return false;
      e.alive = false; e.root.visible = false; e.flash.visible = false;
      alive--; kills++;
      e.root.updateMatrixWorld(true);
      burst(Math.min(burstSeg, touch ? 240 : 420), now, (_k, out) => {
        out.set((Math.random() - 0.5) * 0.5, 0.1 + Math.random() * 1.6, (Math.random() - 0.5) * 0.25);
        e.root.localToWorld(out);
        return zone === "head" || Math.random() < 0.4 ? 1 : 0;
      }, (_s, out) => {
        out.copy(dirIn).multiplyScalar(2 + Math.random() * 4);
        out.x += (Math.random() - 0.5) * 3; out.y += 1 + Math.random() * 3; out.z += (Math.random() - 0.5) * 3;
      });
      return true;
    },
    /** foes still to be dropped (on the field and yet to come) */
    left: () => cfg.total - kills,
    onField: () => alive,
    kills: () => kills,
    total: () => cfg.total,
    mates: () => 0,
    matesOf: () => 0,
    dispose() {
      for (const e of list) scene.remove(e.root);
      for (const t of tracers) scene.remove(t.l);
      scene.remove(cover);
      wallGeos.forEach((g) => g.dispose());
      kit.dispose();
      [tracerGeo, tracerMat].forEach((d) => d.dispose());
    },
  };
}

/** a team battle's orders to your side: how it moves, and where it fires (null: wherever it likes) */
export type March = "free" | "attack" | "hold" | "follow" | "back" | "left" | "right";
export type Sector = "left" | "center" | "right";
export const MARCHES: { id: March; label: string; key: string }[] = [
  { id: "attack", label: "Attack", key: "1" },
  { id: "hold", label: "Hold", key: "2" },
  { id: "follow", label: "Follow", key: "3" },
  { id: "back", label: "Fall back", key: "4" },
  { id: "left", label: "Go left", key: "Q" },
  { id: "right", label: "Go right", key: "E" },
  { id: "free", label: "At will", key: "5" },
];
export const SECTORS: { id: Sector; label: string; key: string }[] = [
  { id: "left", label: "Left", key: "Z" },
  { id: "center", label: "Centre", key: "X" },
  { id: "right", label: "Right", key: "V" },
];

/** what the engine needs of a fight: the 1-vs-N battleground and the team battle both have it */
export type Fight = {
  begin(s: BattleSetup, limitedAmmo?: boolean): void;
  blockRay(o: THREE.Vector3, d: THREE.Vector3, max: number): number | null;
  clear(): void;
  update(dt: number, now: number, eye: THREE.Vector3, hooks: Hooks, moving?: number, playerAlive?: boolean): void;
  live(): THREE.Object3D[];
  damage(e: Enemy, zone: "head" | "body", dirIn: THREE.Vector3, now: number): boolean;
  left(): number; onField(): number; kills(): number; total(): number;
  /** your side still standing (not counting you): on the field and yet to come, and the side's size */
  mates(): number; matesOf(): number;
  /** you fired from here: whoever is near enough hears it */
  alert?(eye: THREE.Vector3): void;
  /** your orders: the sectors are measured from where you stand and look (`yaw`) as you give them */
  /** `moved`: the way of moving was ordered just now (left and right go a stretch further each time) */
  command?(march: March, sector: Sector | null, eye: THREE.Vector3, yaw: number, moved?: boolean): void;
  /** join the fight: the soldier of your side nearest to you steps out and you take its place and health (null: none left) */
  take?(eye: THREE.Vector3): { x: number; z: number; hp: number } | null;
  /** step out again: a soldier takes your place with your health */
  leave?(x: number, z: number, hp: number): void;
  dispose(): void;
};
