/** how the headquarters battle's sides are made up (no 3D here: the setup screen reads it too) */

import { HQ_U } from "./field";

/** a headquarters' own soldiers: x across, l from its front wall, `up` on the upper floor, `mg` at a machine gun */
type Post = { x: number; l: number; up?: boolean; mg?: boolean };
const POSTS: Post[] = [
  // fourteen machine guns on the balconies: ten along the front rail, three on each side
  ...[-12.6, -9.8, -7, -4.2, -1.4, 1.4, 4.2, 7, 9.8, 12.6].map((x) => ({ x, l: -2.3, up: true })),
  ...[-16.8, 16.8].flatMap((x) => [5, 9.5, 14].map((l) => ({ x, l, up: true }))),
  // the ground floor: the hall, the rooms behind it and the command room
  { x: -1.2, l: 6 }, { x: 1.2, l: 6 }, { x: -11, l: 3 }, { x: 11, l: 3 },
  ...[-12, -8.5, -4.5, 4.5, 8.5, 12].map((x) => ({ x, l: 2.5 })),
  ...[-3, 3].map((x) => ({ x, l: 16 })), ...[-4, 4].flatMap((x) => [14, 18].map((l) => ({ x, l }))),
  { x: -7.5, l: 10 }, { x: 7.5, l: 10 },
  // (and ten more: the hall, the side rooms and the corners at the back)
  ...[-4.5, 4.5].map((x) => ({ x, l: 8.5 })), ...[-12, 12].map((x) => ({ x, l: 9.5 })), ...[-9.5, 9.5].flatMap((x) => [15, 18.5].map((l) => ({ x, l }))), ...[-10, 10].map((x) => ({ x, l: 4.8 })),
  // the upper floor: ten more, at the head of the stairs and down the strips beside the stairwell
  ...[-14.4, -12.5, -10.5, 10.5, 12.5, 14.4].map((x) => ({ x, l: 19, up: true })),
  ...[-14.5, 14.5].flatMap((x) => [12, 15].map((l) => ({ x, l, up: true }))),
  // (and eight more across the front rooms above the hall)
  ...[-5, 5].map((x) => ({ x, l: 4, up: true })), ...[-8, 8].map((x) => ({ x, l: 7, up: true })), ...[-11.5, 11.5].map((x) => ({ x, l: 4.5, up: true })), ...[-3, 3].map((x) => ({ x, l: 8.5, up: true })),
];
/** a place out on a balcony: each has a machine gun fixed to it, that stays when its gunner falls */
export const onBalcony = (p: Post) => !!p.up && (p.l < 0 || Math.abs(p.x) > 15);
for (const p of POSTS) p.mg = onBalcony(p);
export const GARRISON = POSTS;

/** the rear line: thirty on the three low walls; when they first go out, eighty more come up at the sides: thirty for the walls and fifty to scatter on the covers in front of them */
export const REAR = 30, COVER_DEF = 50;
/** more on the ground floor, to go up and take the place of whoever falls at a machine gun */
export const SPARES: { x: number; l: number }[] = [3.8, 5.4].flatMap((l) => [-10, -7.5, -5.5, -3.5, -1.2, 1.2, 3.5, 5.5, 7.5, 10].map((x) => ({ x, l })));
/** waiting on the ground floor: they take the rear walls when the rear line goes out to attack */
export const FILLERS: { x: number; l: number }[] = [];

/** squads of this many; the army is this many squads; support comes in squads too */
export const SQUAD = 20, SQUADS = 10;
export const ARMY = SQUAD * SQUADS;
/** each side, all told, at the start */
/** the snipers at the third-floor windows of a house */
export const SNIPERS = 12;
export const SIDE = ARMY + REAR + GARRISON.length + FILLERS.length + SPARES.length + SNIPERS;

/** a squad stands in one plain box: five across, four deep */
export function patternAt(_pat: number, j: number): [number, number] {
  return [((j % 5) - 2) * 2.8, Math.floor(j / 5) * 2.8];
}

/**
 * Where squad number `slot` stands (its centre: across, and metres back from the middle): stage 2 is the middle of the
 * field, where the army starts; stage 1 is beside its own house, where support waits.
 */
export function slotAt(stage: number, slot: number, team = 0): [number, number] {
  if (stage <= 1) {
    // beside the house, on both sides of it
    const s = slot % 2 ? 1 : -1, k = slot >> 1, col = k % 4, row = Math.floor(k / 4) % 3;
    return [s * (33 + col * 14), HQ_U + 8 - row * 10];
  }
  return LAYOUTS[team === 0 ? layout : enemyLayout].at(slot);
}

/** the ways the army can stand at the start (the squads are the same boxes; only where they stand changes) */
export const LAYOUTS: { name: string; note: string; at: (n: number) => [number, number] }[] = [
  { name: "Boxes", note: "two rows of five", at: (n) => [((n % 5) - 2) * 18, 16 + Math.floor(n / 5) * 16] },
  { name: "Line", note: "one wide row", at: (n) => [(n - 4.5) * 17.5, 22] },
  { name: "Wedge", note: "the middle ahead, the flanks back", at: (n) => [(n - 4.5) * 16, 14 + Math.abs(n - 4.5) * 4.5] },
  { name: "Flanks", note: "five left, five right, the middle open", at: (n) => { const k = n % 5; return [(n < 5 ? -1 : 1) * (22 + (k % 3) * 22), 16 + Math.floor(k / 3) * 16]; } },
  { name: "Crescent", note: "a curved arc, the flanks forward round the middle", at: (n) => { const a = (n - 4.5) * 0.2; return [Math.sin(a) * 80, 12 + ((Math.cos(a) - Math.cos(0.9)) / (1 - Math.cos(0.9))) * 18]; } },
  { name: "Stagger", note: "three rows, each offset", at: (n) => { const r = n < 4 ? 0 : n < 7 ? 1 : 2, k = r === 0 ? n : r === 1 ? n - 4 : n - 7, c = r === 0 ? 4 : 3; return [(k - (c - 1) / 2) * 22, 14 + r * 15]; } },
];
let layout = 0, enemyLayout = 0;
/** the other side picks its own formation, anew each battle */
export const rollEnemyLayout = () => { enemyLayout = Math.floor(Math.random() * LAYOUTS.length); };
export const getLayout = () => layout;
export const setLayout = (n: number) => { layout = Math.max(0, Math.min(LAYOUTS.length - 1, n)); };
