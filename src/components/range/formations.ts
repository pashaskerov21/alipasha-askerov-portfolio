/** how the headquarters battle's sides are made up (no 3D here: the setup screen reads it too) */

import { HQ_U, REAR_U, START_U } from "./field";

export type FormationId = "line" | "center" | "left" | "right" | "pincer" | "waves" | "defend";
/** `lanes`: attackers on the side's own left, middle and right */
export type Formation = { id: FormationId; label: string; lanes: [number, number, number]; note: string };

export const FORMATIONS: Formation[] = [
  { id: "line", label: "Even line", lanes: [50, 50, 50], note: "Everyone advances together" },
  { id: "center", label: "Centre push", lanes: [25, 100, 25], note: "The middle goes first, the flanks follow" },
  { id: "left", label: "Left hook", lanes: [90, 35, 25], note: "Weight on the left, round to the side door" },
  { id: "right", label: "Right hook", lanes: [25, 35, 90], note: "Weight on the right, round to the side door" },
  { id: "pincer", label: "Pincer", lanes: [70, 10, 70], note: "Both flanks at once" },
  { id: "waves", label: "Waves", lanes: [50, 50, 50], note: "Three waves, 20 seconds apart" },
  { id: "defend", label: "Counter", lanes: [50, 50, 50], note: "Hold for a minute, then attack" },
];

/** the headquarters' own 40 (20 in the building, 20 round it): x across, l from its front wall, `up` on a balcony */
export const GARRISON: { x: number; l: number; up?: boolean; sniper?: boolean }[] = [
  ...[-9.5, -6.5, 6.5, 9.5].map((x) => ({ x, l: -4.8 })), // behind the sandbags
  { x: -1.2, l: 6 }, { x: 1.2, l: 6 }, { x: -11, l: 3 }, { x: 11, l: 3 }, // the hall
  { x: -3, l: 16 }, { x: 3, l: 16 }, // the command room
  ...[-7.5, -2.5, 2.5, 7.5].map((x) => ({ x, l: -2.2, up: true })), // the front balcony
  ...[-12.5, -5.5, 5.5, 12.5].map((x) => ({ x, l: -2.4, up: true, sniper: true })), // its four snipers
  { x: -16.8, l: 7, up: true }, { x: -16.8, l: 13, up: true }, { x: 16.8, l: 7, up: true }, { x: 16.8, l: 13, up: true },
  // round the building: 8 in front, 4 down each side, and 4 more up on the front balcony
  ...[-23, -20, -17, -14, 14, 17, 20, 23].map((x) => ({ x, l: -6.5 })),
  ...[-22, 22].flatMap((x) => [3, 6, 13, 16].map((l) => ({ x, l }))),
  ...[-10, 10].map((x) => ({ x, l: -2.2, up: true })),
];
export const REAR = 30;
/** waiting on the ground floor: they take over the rear walls when the rear line leaves, then follow it */
export const RESERVE: { x: number; l: number }[] = Array.from({ length: 30 }, (_, i) => ({ x: -12 + (i % 10) * 2.65, l: 7.4 + Math.floor(i / 10) * 1.6 }));
export const ATTACKERS = 150;
/** each side, all told */
export const SIDE = ATTACKERS + REAR + GARRISON.length + RESERVE.length;

export const LANE_X = 66; // the flank lanes' middle

/** where a formation's attackers stand at the start: x as the side itself sees it, u metres back from the middle */
export function attackerSpots(f: Formation) {
  return f.lanes.flatMap((n, lane) => Array.from({ length: n }, (_, i) => {
    const col = i % 10, rank = Math.floor(i / 10);
    return { lane, i, col, rank, ranks: Math.ceil(n / 10), x: (lane - 1) * LANE_X + (col - 4.5) * 3.6, u: START_U + rank * 3.2 };
  }));
}

/**
 * An attacker's orders: when it sets off (s) and the points it makes for, as its own side sees the field (x across,
 * u metres back from the middle, negative in the other half). The middle goes at the front of the headquarters, a
 * flank round to the side door on its side.
 */
export function attackerRoute(f: Formation, { lane, col, rank, ranks }: ReturnType<typeof attackerSpots>[number]) {
  const side = lane - 1, cx = side * LANE_X;
  const go = f.id === "waves" ? Math.floor((rank * 3) / ranks) * 20 : f.id === "defend" ? 60 : f.id === "center" && lane !== 1 ? 30 : 0;
  const way: [number, number][] = [
    [cx + (col - 4.5) * 2, 0],
    [cx * 0.75 + (col - 4.5) * 1.5, -(REAR_U - 8)],
    side === 0 ? [(col - 4.5) * 0.8, -(HQ_U - 12)] : [side * 26, -(HQ_U + 10)],
  ];
  return { go, way };
}
