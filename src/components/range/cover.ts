import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BACK_U, START_U, HALF_X, HALF_Z, HQ_FLOOR, HQ_U, MID_Z, REAR_U, REAR_X } from "./field";

export { BACK_U, START_U, HALF_X, HALF_Z, HQ_FLOOR, HQ_U, MID_Z, REAR_U, REAR_X };

/**
 * The team battle's field: its size, the two headquarters, the walls, and how rounds and walkers meet them.
 * Your half is toward +z, theirs is its mirror. `u` is metres from the middle toward a side's own back.
 */

/** a box that stops rounds: footprint (centre, across, deep), top height `h` and bottom `y` (m). A `slab` is a floor: walkers ignore it */
export type Box = { x: number; z: number; w: number; d: number; h: number; y?: number; slab?: boolean };

/** a side's z at `u` metres from the middle (team 0 is yours) */
export const sideZ = (team: number, u: number) => MID_Z + (team === 0 ? u : -u);

export const LOW = 1.15; // crouch behind it, shoot over it standing
const TALL = 2.4; // hides a standing soldier
const THICK = 0.6;
export const HQ_TOP = 7;
/** the third storey's top, and the twelve windows in its front wall (x, own metres) the snipers stand at, a little behind the glass */
const T3 = HQ_TOP + 3;
export const SNIPE_X = Array.from({ length: 12 }, (_, i) => -13.75 + i * 2.5);
export const SNIPE_L = 1.3;

type Local = { x0: number; x1: number; l0: number; l1: number; y: number; h: number; slab?: boolean };
const part = (x0: number, x1: number, l0: number, l1: number, y: number, h: number, slab = false): Local => ({ x0, x1, l0, l1, y, h, slab });
/** a wall along x (at depth `l`) or along the depth (at `x`), half a metre thick */
const across = (x0: number, x1: number, l: number, y: number, h: number) => part(x0, x1, l - 0.25, l + 0.25, y, h);
const along = (x: number, l0: number, l1: number, y: number, h: number) => part(x - 0.25, x + 0.25, l0, l1, y, h);
const F = HQ_FLOOR, R = F + 0.85; // the upper floor, and the top of a balcony rail

/** the building in its own metres: x across, l from the front wall (0) to the back (20) */
const HQ: Local[] = [
  // ground storey: main door in front, a door in each side, and one at the back into the command room
  across(-15, -3, 0, 0, F), across(3, 15, 0, 0, F), across(-15, -3, 20, 0, F), across(3, 15, 20, 0, F),
  along(-15, 0, 8, 0, F), along(-15, 12, 20, 0, F), along(15, 0, 8, 0, F), along(15, 12, 20, 0, F),
  across(-15, -8, 6, 0, F), across(8, 15, 6, 0, F),
  along(-6, 12, 20, 0, F), along(6, 12, 20, 0, F), across(-6, -2, 12, 0, F), across(2, 6, 12, 0, F),
  part(-2, 2, 4.4, 5, 0, LOW),
  // upper floor (open over the back middle, the stairs left clear)
  part(-15, 15, 0, 10, F - 0.3, F, true), part(-15, 15, 18, 20, F - 0.3, F, true),
  part(-15, -14, 10, 18, F - 0.3, F, true), part(14, 15, 10, 18, F - 0.3, F, true),
  // upper walls, with doors out to the balconies
  across(-15, -11, 0, F, HQ_TOP), across(-8, 8, 0, F, HQ_TOP), across(11, 15, 0, F, HQ_TOP), across(-15, 15, 20, F, HQ_TOP),
  along(-15, 0, 6, F, HQ_TOP), along(-15, 9, 20, F, HQ_TOP), along(15, 0, 6, F, HQ_TOP), along(15, 9, 20, F, HQ_TOP),
  // balconies and their rails: one along the front, one on each side
  part(-15, 15, -3, 0, F - 0.3, F, true), part(-18, -15, 3, 17, F - 0.3, F, true), part(15, 18, 3, 17, F - 0.3, F, true),
  across(-15, 15, -3, F, R), along(-15, -3, 0, F, R), along(15, -3, 0, F, R),
  along(-18, 3, 17, F, R), across(-18, -15, 3, F, R), across(-18, -15, 17, F, R),
  along(18, 3, 17, F, R), across(15, 18, 3, F, R), across(15, 18, 17, F, R),
  // third storey: a floor on the upper walls (open over the stairwell, where the second flights climb), a front wall of twelve windows, solid sides and back, and a roof
  part(-15, 15, 0, 10, HQ_TOP - 0.3, HQ_TOP, true), part(-15, 15, 18, 20, HQ_TOP - 0.3, HQ_TOP, true),
  part(-15, -14, 10, 18, HQ_TOP - 0.3, HQ_TOP, true), part(14, 15, 10, 18, HQ_TOP - 0.3, HQ_TOP, true),
  across(-15, 15, 0, HQ_TOP, HQ_TOP + 0.95), across(-15, 15, 0, T3 - 0.7, T3),
  ...Array.from({ length: 13 }, (_, i) => part(Math.max(-15, -15 + i * 2.5 - 0.4), Math.min(15, -15 + i * 2.5 + 0.4), -0.25, 0.25, HQ_TOP, T3)),
  along(-15, 0, 20, HQ_TOP, T3), along(15, 0, 20, HQ_TOP, T3), across(-15, 15, 20, HQ_TOP, T3),
  part(-15.3, 15.3, -0.3, 20.3, T3, T3 + 0.3, true),
  // sandbags for the guard round the building, then before the main door
  part(-24, -13, -8.1, -7.5, 0, LOW), part(13, 24, -8.1, -7.5, 0, LOW),
  part(-23.8, -23.2, 2, 7.5, 0, LOW), part(-23.8, -23.2, 11.5, 17, 0, LOW), part(23.2, 23.8, 2, 7.5, 0, LOW), part(23.2, 23.8, 11.5, 17, 0, LOW),
  part(-11, -5, -6.6, -6, 0, LOW), part(5, 11, -6.6, -6, 0, LOW),
];
/** the two flights, rising from l = 10 to l = 18 */
const STAIRS = [[-14, -9], [9, 14]] as const;
const STAIR_L0 = 10, STAIR_L1 = 18;
/** the second flights, over the first: from the upper floor at l = 18 back to the third floor at l = 10 */
const RISE2 = HQ_TOP - HQ_FLOOR;
/** (they stand beside the first flights, in the middle of the stairwell: up the first, along the landing at the back, and back up the second) */
const STAIRS2 = [[-8.5, -3.5], [3.5, 8.5]] as const;

function hqBoxes(team: number): Box[] {
  return HQ.map((p) => ({ x: (p.x0 + p.x1) / 2, w: p.x1 - p.x0, z: sideZ(team, HQ_U + (p.l0 + p.l1) / 2), d: p.l1 - p.l0, y: p.y, h: p.h, slab: p.slab }));
}

/** the middle ground: walls scattered afresh each round, the same for both halves */
function scatter(): Box[] {
  const out: Box[] = [];
  const add = (x: number, u: number, w: number, h: number, d = THICK) => { for (const t of [0, 1]) out.push({ x, z: sideZ(t, u), w, d, h }); };
  const jit = (n: number) => (Math.random() - 0.5) * n;
  // three belts, one piece to each stretch across, so no lane is ever left bare
  for (const [u, n] of [[9, 6], [27, 8], [45, 7], [64, 8]] as const) {
    const step = (HALF_X * 2) / n;
    for (let i = 0; i < n; i++) {
      const x = -HALF_X + step * (i + 0.5) + jit(step * 0.4), z = u + jit(7), kind = Math.random();
      if (kind < 0.55) add(x, z, 6 + jit(3), LOW);
      else if (kind < 0.75) add(x, z, 5 + jit(2), TALL);
      else if (kind < 0.9) { add(x, z, 6, LOW); add(x - 3, z + 2, THICK, LOW, 4); } // a corner
      else add(x, z, 4, TALL, 3); // a block
    }
  }
  return out;
}

/** every wall on the field this round */
export const COVER: Box[] = [];
export function layField() {
  COVER.length = 0;
  COVER.push(...scatter(), ...hqBoxes(0), ...hqBoxes(1));
  for (const t of [0, 1]) for (const x of REAR_X) COVER.push({ x, z: sideZ(t, REAR_U), w: 20, d: THICK, h: LOW });
}

/**
 * How far along a ray (from `o` along unit `d`, up to `max` m) it first meets a box, or null.
 */
export function rayBoxes(boxes: Box[], o: THREE.Vector3, d: THREE.Vector3, max: number): number | null {
  let best = max, found = false;
  const ix = 1 / (d.x || 1e-9), iy = 1 / (d.y || 1e-9), iz = 1 / (d.z || 1e-9);
  const minX = Math.min(o.x, o.x + d.x * max), maxX = Math.max(o.x, o.x + d.x * max);
  const minZ = Math.min(o.z, o.z + d.z * max), maxZ = Math.max(o.z, o.z + d.z * max);
  for (const b of boxes) {
    const hw = b.w / 2, hd = b.d / 2;
    if (b.x - hw > maxX || b.x + hw < minX || b.z - hd > maxZ || b.z + hd < minZ) continue;
    let a = (b.x - hw - o.x) * ix, c = (b.x + hw - o.x) * ix;
    let t0 = Math.min(a, c), t1 = Math.max(a, c);
    a = (b.z - hd - o.z) * iz; c = (b.z + hd - o.z) * iz;
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    a = ((b.y ?? 0) - o.y) * iy; c = (b.h - o.y) * iy;
    t0 = Math.max(t0, Math.min(a, c), 0); t1 = Math.min(t1, Math.max(a, c));
    if (t0 <= t1 && t0 < best) { best = t0; found = true; }
  }
  return found ? best : null;
}

/**
 * Keeps a walker (radius `r`, feet at `y`) out of the walls: `p` is where it wants to be, (`fromX`, `fromZ`) where it
 * was. `slide` carries one that walked into a face along it, toward the nearer end, so it gets round.
 */
export function pushOut(p: { x: number; z: number }, fromX: number, fromZ: number, r: number, slide = 0, y = 0) {
  for (const b of COVER) {
    if (b.slab || b.h <= y + 0.5 || (b.y ?? 0) >= y + 1.6) continue;
    const hw = b.w / 2 + r, hd = b.d / 2 + r;
    if (Math.abs(p.x - b.x) >= hw || Math.abs(p.z - b.z) >= hd) continue;
    if (Math.abs(fromX - b.x) >= hw) {
      p.x = b.x + Math.sign(fromX - b.x) * hw;
      if (b.d > b.w) p.z += (p.z < b.z ? -1 : 1) * slide;
    } else {
      p.z = b.z + (fromZ < b.z ? -hd : hd);
      p.x += (p.x < b.x ? -1 : 1) * slide;
    }
  }
}

/** the height underfoot at (x, z) for a walker whose feet are at `y`: the ground, a stair, or the upper floor */
export function floorAt(x: number, z: number, y: number): number {
  let best = 0;
  for (const t of [0, 1]) {
    const l = (t === 0 ? z - MID_Z : MID_Z - z) - HQ_U;
    if (l < -3 || l > 20 || Math.abs(x) > 18) continue;
    const take = (h: number) => { if (h > best && h <= y + 0.7) best = h; };
    if (l >= STAIR_L0 && l <= STAIR_L1 && STAIRS.some(([a, b]) => x > a && x < b)) take(F * Math.ceil((l - STAIR_L0) / 0.8 - 1e-6) / 10);
    if (l >= STAIR_L0 && l <= STAIR_L1 && STAIRS2.some(([a, b]) => x > a && x < b)) take(F + RISE2 * Math.ceil((STAIR_L1 - l) / 0.8 - 1e-6) / 10);
    for (const p of HQ) if (p.slab && x >= p.x0 && x <= p.x1 && l >= p.l0 && l <= p.l1) take(p.h);
  }
  return best;
}

/** is (x, z) within a side's headquarters (balconies too)? */
export function inHQ(team: number, x: number, z: number) {
  const l = (team === 0 ? z - MID_Z : MID_Z - z) - HQ_U;
  return l > -3 && l < 20 && Math.abs(x) < (l > 3 && l < 17 ? 18 : 15);
}

/** the walls' drawing: dark fill, light outlines, a stripe under each top edge, and the stairs */
export function createCover(scene: THREE.Scene, fill: THREE.Material, edge: THREE.Material, stripe: THREE.Material) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  let geos: THREE.BufferGeometry[] = [];
  const clear = () => { group.clear(); geos.forEach((g) => g.dispose()); geos = []; };
  /** draw what `layField` just laid */
  function build() {
    clear();
    const box = (b: Box, grow = 0, h = b.h - (b.y ?? 0), y = (b.h + (b.y ?? 0)) / 2) => new THREE.BoxGeometry(b.w + grow, h, b.d + grow).translate(b.x, y, b.z);
    const solid = COVER.map((b) => box(b));
    for (const t of [0, 1]) for (const [a, c] of STAIRS) for (let i = 0; i < 10; i++) {
      const l = STAIR_L0 + (i + 0.5) * 0.8;
      { const h = (F * (i + 1)) / 10; solid.push(new THREE.BoxGeometry(c - a, h, 0.8).translate((a + c) / 2, h / 2, sideZ(t, HQ_U + l))); }
    }
    for (const t of [0, 1]) for (const [a, c] of STAIRS2) for (let i = 0; i < 10; i++) {
      const l = STAIR_L1 - (i + 0.5) * 0.8, h = (RISE2 * (i + 1)) / 10;
      solid.push(new THREE.BoxGeometry(c - a, h, 0.8).translate((a + c) / 2, F + h / 2, sideZ(t, HQ_U + l)));
    }
    const outlines = solid.map((g) => new THREE.EdgesGeometry(g));
    const bands = COVER.filter((b) => !b.slab).map((b) => box(b, 0.02, 0.05, b.h - 0.03));
    geos = [mergeGeometries(solid), mergeGeometries(outlines), mergeGeometries(bands)];
    [...solid, ...outlines, ...bands].forEach((g) => g.dispose());
    group.add(new THREE.Mesh(geos[0], fill), new THREE.LineSegments(geos[1], edge), new THREE.Mesh(geos[2], stripe));
  }
  return { group, build, dispose() { clear(); scene.remove(group); } };
}
