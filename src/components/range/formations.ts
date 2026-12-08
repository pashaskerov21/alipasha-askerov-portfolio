/** how the headquarters battle's sides are made up (no 3D here: the setup screen reads it too) */

import { HQ_U, REAR_U, START_U } from "./field";

export type FormationId = "line" | "center" | "left" | "right" | "pincer" | "waves" | "defend" | "turan";
/** `lanes`: attackers on the side's own left, middle and right */
export type Formation = { id: FormationId; label: string; lanes: [number, number, number]; note: string };

export const FORMATIONS: Formation[] = [
  { id: "line", label: "Even line", lanes: [90, 110, 90], note: "Everyone advances together" },
  { id: "center", label: "Centre push", lanes: [80, 130, 80], note: "The middle goes first, the flanks follow" },
  { id: "left", label: "Left hook", lanes: [130, 100, 60], note: "Weight on the left, round to the side door" },
  { id: "right", label: "Right hook", lanes: [60, 100, 130], note: "Weight on the right, round to the side door" },
  { id: "pincer", label: "Pincer", lanes: [120, 50, 120], note: "Both flanks at once" },
  { id: "waves", label: "Waves", lanes: [90, 110, 90], note: "Three waves, 20 seconds apart" },
  { id: "defend", label: "Counter", lanes: [90, 110, 90], note: "Hold for a minute, then attack" },
  { id: "turan", label: "Turan", lanes: [80, 130, 80], note: "The centre feigns a retreat, then both wings close in a crescent" },
];

/** the headquarters' own 120 (in the building and round it), six of them on machine guns: x across, l from its front wall, `up` on a balcony */
export const GARRISON: { x: number; l: number; up?: boolean; mg?: boolean }[] = [
  ...[-9.5, -6.5, 6.5, 9.5].map((x) => ({ x, l: -4.8 })), // behind the sandbags
  { x: -1.2, l: 6 }, { x: 1.2, l: 6 }, { x: -11, l: 3 }, { x: 11, l: 3 }, // the hall
  { x: -3, l: 16 }, { x: 3, l: 16 }, // the command room
  ...[-7.5, -2.5, 2.5, 7.5].map((x) => ({ x, l: -2.2, up: true })), // the front balcony
  ...[-12.5, -5.5, 5.5, 12.5].map((x) => ({ x, l: -2.4, up: true, mg: true })), // four machine guns on it
  { x: -16.8, l: 7, up: true }, { x: -16.8, l: 13, up: true }, { x: 16.8, l: 7, up: true }, { x: 16.8, l: 13, up: true },
  // round the building: 8 in front, 4 down each side, and 4 more up on the front balcony
  ...[-23, -20, -17, -14, 14, 17, 20, 23].map((x) => ({ x, l: -6.5 })),
  ...[-22, 22].flatMap((x) => [3, 6, 13, 16].map((l) => ({ x, l }))),
  ...[-10, 10].map((x) => ({ x, l: -2.2, up: true })),
  // 30 more defenders: between those along the front rail (one row, so no gunner stands in another's way), then the rooms
  ...[-13.8, -8.7, -4, -1, 1, 4, 8.7, 13.8].map((x) => ({ x, l: -2.3, up: true })),
  ...[-16.8, 16.8].flatMap((x) => [4.5, 10, 15.5].map((l) => ({ x, l, up: true }))),
  ...[-9.5, 9.5].map((x) => ({ x, l: 1.4, up: true })), // upstairs, at the doors to the front balcony
  ...[-4, 4].map((x) => ({ x, l: 3, up: true })),
  ...[-13.4, 13.4].map((x) => ({ x, l: 7.5, up: true })), // and to the side ones
  ...[-12, -8.5, -4.5, 4.5, 8.5, 12].map((x) => ({ x, l: 2.5 })), // downstairs, behind the front wall
  ...[-4, 4].flatMap((x) => [14, 18].map((l) => ({ x, l }))), // the command room
  // a machine gun on each side balcony
  ...[-16.8, 16.8].map((x) => ({ x, l: 8.7, up: true, mg: true })),
  // an outer line before the front, along the sides and behind, by the back door
  ...[-19, -17, -15, -13, -11, -9, -7, -5, 5, 7, 9, 11, 13, 15, 17, 19].map((x) => ({ x, l: -12 })),
  ...[-26.5, 26.5].flatMap((x) => [4, 7, 13, 16].map((l) => ({ x, l }))),
  ...[-14, -11, -8, -5, 5, 8, 11, 14].map((x) => ({ x, l: 23.5 })),
  // and more at every wall inside
  ...[-13.6, -7, 7, 13.6].map((x) => ({ x, l: 1.4 })),
  ...[-7.5, 7.5].flatMap((x) => [10, 13].map((l) => ({ x, l }))),
  ...[-3, 3].map((x) => ({ x, l: 10 })),
  ...[-11, -7, -2, 2, 7, 11].map((x) => ({ x, l: 5.5, up: true })),
];
export const REAR = 30;
/** a place out on a balcony: each has a machine gun fixed to it, that stays when its gunner falls */
export const onBalcony = (p: (typeof GARRISON)[number]) => !!p.up && (p.l < 0 || Math.abs(p.x) > 15);
for (const p of GARRISON) p.mg = onBalcony(p);
/** more on the ground floor, to go up and take the place of whoever falls on a balcony */
export const SPARES: { x: number; l: number }[] = [3.8, 5.4].flatMap((l) => [-10, -7.5, -5.5, -3.5, -1.2, 1.2, 3.5, 5.5, 7.5, 10].map((x) => ({ x, l })));
/** waiting on the ground floor: they take over the rear walls when the rear line leaves, then follow it */
export const RESERVE: { x: number; l: number }[] = Array.from({ length: 50 }, (_, i) => ({ x: -12 + (i % 13) * 2, l: 7.2 + Math.floor(i / 13) * 1.2 }));
export const ATTACKERS = 290;
/** each side, all told */
export const SIDE = ATTACKERS + REAR + GARRISON.length + RESERVE.length + SPARES.length;

export const LANE_X = 66; // the flank lanes' middle

/** where a formation's attackers stand at the start: x as the side itself sees it, u metres back from the middle */
export function attackerSpots(f: Formation) {
  return f.lanes.flatMap((n, lane) => Array.from({ length: n }, (_, i) => {
    const col = i % 10, rank = Math.floor(i / 10);
    // Turan's wings start far back and wide, out of the way; everyone else in ranks in its lane
    const wing = f.id === "turan" && lane !== 1;
    return { lane, i, col, rank, ranks: Math.ceil(n / 10), x: (lane - 1) * (wing ? WING_X : LANE_X) + (col - 4.5) * (wing ? 2.2 : 3.6), u: wing ? START_U + 24 + rank * 3 : START_U + rank * 3.2 };
  }));
}

/**
 * Turan, as its own side sees the field: how far out the wings ride, how far back the centre falls, and where each of
 * a wing ends up: on a crescent behind those who followed, its horns reaching back along their sides.
 */
export const WING_X = 82, TURAN_BACK = REAR_U - 12;
export function wingRoute(side: number, col: number, rank: number): [number, number][] {
  const reach = col / 9; // 0 at the horn's tip, 1 where the two wings meet
  const end: [number, number] = [side * (60 - reach * 56) + side * rank * 1.5, 34 - Math.sin(reach * Math.PI / 2) * 30 - rank * 2.6];
  return [[side * WING_X, 40], [side * 70, end[1]], end];
}

/**
 * An attacker's orders: when it sets off (s) and the points it makes for, as its own side sees the field (x across,
 * u metres back from the middle, negative in the other half). The middle goes at the front of the headquarters, a
 * flank round to the side door on its side.
 */
export function attackerRoute(f: Formation, { lane, col, rank, ranks }: ReturnType<typeof attackerSpots>[number]) {
  const side = lane - 1, cx = side * LANE_X;
  // (as the sketch plays it; in the battle the retreat and the wings wait on what the enemy does)
  if (f.id === "turan") {
    const x = cx + (col - 4.5) * 2.6;
    if (side === 0) return { go: 0, way: [[x, 2], [x, TURAN_BACK - rank * 2], [x * 0.9, 46 - rank * 2]] as [number, number][] };
    return { go: 24, way: wingRoute(side, col, rank) };
  }
  const go = f.id === "waves" ? Math.floor((rank * 3) / ranks) * 20 : f.id === "defend" ? 60 : f.id === "center" && lane !== 1 ? 30 : 0;
  const way: [number, number][] = [
    [cx + (col - 4.5) * 2, 0],
    [cx * 0.75 + (col - 4.5) * 1.5, -(REAR_U - 8)],
    side === 0 ? [(col - 4.5) * 0.8, -(HQ_U - 12)] : [side * 26, -(HQ_U + 10)],
  ];
  return { go, way };
}
