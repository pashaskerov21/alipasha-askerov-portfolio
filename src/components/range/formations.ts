/** how the headquarters battle's sides are made up (no 3D here: the setup screen reads it too) */

import { HQ_U, REAR_U } from "./field";

/** a headquarters' own soldiers: x across, l from its front wall, `up` on the upper floor, `mg` at a machine gun */
type Post = { x: number; l: number; up?: boolean; mg?: boolean };
const POSTS: Post[] = [
  // ten machine guns on the balconies: six along the front rail, two on each side one
  ...[-12, -7, -2.5, 2.5, 7, 12].map((x) => ({ x, l: -2.3, up: true })),
  ...[-16.8, 16.8].flatMap((x) => [6, 11].map((l) => ({ x, l, up: true }))),
  // the ground floor: the hall, the rooms behind it and the command room
  { x: -1.2, l: 6 }, { x: 1.2, l: 6 }, { x: -11, l: 3 }, { x: 11, l: 3 },
  ...[-12, -8.5, -4.5, 4.5, 8.5, 12].map((x) => ({ x, l: 2.5 })),
  ...[-3, 3].map((x) => ({ x, l: 16 })), ...[-4, 4].flatMap((x) => [14, 18].map((l) => ({ x, l }))),
  { x: -7.5, l: 10 }, { x: 7.5, l: 10 },
  // the upper floor: ten more, at the head of the stairs and down the strips beside the stairwell
  ...[-14.4, -12.5, -10.5, 10.5, 12.5, 14.4].map((x) => ({ x, l: 19, up: true })),
  ...[-14.5, 14.5].flatMap((x) => [12, 15].map((l) => ({ x, l, up: true }))),
];
/** a place out on a balcony: each has a machine gun fixed to it, that stays when its gunner falls */
export const onBalcony = (p: Post) => !!p.up && (p.l < 0 || Math.abs(p.x) > 15);
for (const p of POSTS) p.mg = onBalcony(p);
export const GARRISON = POSTS;

export const REAR = 30;
/** more on the ground floor, to go up and take the place of whoever falls at a machine gun */
export const SPARES: { x: number; l: number }[] = [3.8, 5.4].flatMap((l) => [-10, -7.5, -5.5, -3.5, -1.2, 1.2, 3.5, 5.5, 7.5, 10].map((x) => ({ x, l })));
/** waiting on the ground floor: they take the rear walls when the rear line goes out to attack */
export const FILLERS: { x: number; l: number }[] = Array.from({ length: REAR }, (_, i) => ({ x: -12 + (i % 13) * 2, l: 7.2 + Math.floor(i / 13) * 1.2 }));

/** squads of this many; the army is this many squads; support comes in squads too */
export const SQUAD = 20, SQUADS = 10;
export const ARMY = SQUAD * SQUADS;
/** each side, all told, at the start */
export const SIDE = ARMY + REAR + GARRISON.length + FILLERS.length + SPARES.length;

/** the stages of the field: 1 round the house, 2 your half, 3 theirs, 4 the assault on their house */
export const STAGES = ["Round the house", "Your half", "Their half", "Assault"];
/** the line of stage 2 and of stage 3, as metres from the middle toward a side's own back */
export const STAGE_U = [0, 0, REAR_U - 18, -36];

/** where a soldier stands in a squad: across, and metres back from its front. The seven shapes are used in turn */
export const PATTERNS = 7;
export function patternAt(pat: number, j: number): [number, number] {
  const rows = (sizes: number[], gap: number, back: number): [number, number] => {
    let r = 0, i = j;
    while (r < sizes.length - 1 && i >= sizes[r]) { i -= sizes[r]; r++; }
    return [(i - (sizes[r] - 1) / 2) * gap, r * back];
  };
  switch (pat % PATTERNS) {
    case 0: return [((j % 10) - 4.5) * 1.5, Math.floor(j / 10) * 1.6]; // two ranks
    case 1: return rows([1, 2, 3, 4, 5, 5], 1.7, 1.5); // a wedge
    case 2: return [((j % 4) - 1.5) * 1.6, Math.floor(j / 4) * 1.8]; // a column
    case 3: return rows([7, 6, 7], 1.7, 1.8); // three ranks, the middle one short
    case 4: return j < 6 ? [(j - 2.5) * 1.8, 0] : j < 12 ? [(j - 8.5) * 1.8, 6] : [j % 2 ? 4.5 : -4.5, 1.5 + Math.floor((j - 12) / 2) * 1.4]; // a hollow box
    case 5: { const r = Math.floor(j / 5), i = j % 5; return [(i - 2 + r * 1.2 - 1.8) * 1.6, r * 1.5]; } // an echelon
    default: return rows([2, 4, 6, 4, 2, 2], 1.6, 1.5); // a diamond
  }
}

/**
 * Where squad number `slot` stands at a stage (its centre: across, and metres back from the middle): round the house on
 * both sides at stage 1, in a line across the field at 2 and 3 (further ranks behind).
 */
export function slotAt(stage: number, slot: number): [number, number] {
  if (stage <= 1) {
    const s = slot % 2 ? 1 : -1, k = slot >> 1, col = k % 4, row = Math.floor(k / 4) % 3;
    return [s * (33 + col * 14), HQ_U + 8 - row * 10];
  }
  return [((slot % 10) - 4.5) * 17, STAGE_U[stage] + Math.floor(slot / 10) * 11];
}
