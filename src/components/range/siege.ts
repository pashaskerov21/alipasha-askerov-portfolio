import { HQ_U, MID_Z, REAR_U, sideZ } from "./cover";

/**
 * The assault on a headquarters. A side's attackers do not go in one by one: whoever is out on the field makes for one
 * rally point, on whichever flank the enemy is thinnest. Once enough are there (or they have waited long enough), the
 * whole force goes at once: round to several doors, a pause beside them until
 * all are in place, grenades in, and then everyone through together. A handful does the same as a single tight team.
 */

type Soldier = { x: number; z: number; alive: boolean; team: number };
export type SiegeOrder = {
  way: [number, number][]; post: boolean; station?: boolean; climb?: unknown; flag?: number; retreat?: boolean; cover?: unknown;
  /** with nowhere to walk, it stays and fires instead of making for the enemy */ hold?: boolean;
  /** running in at a door */ rush?: boolean;
  /** has been in at a door: on its own for a while */ stormed?: number;
  /** keeps to its own headquarters: no part of any assault */ defender?: boolean;
  squad?: Assault;
};
/** one gathering and what becomes of it */
export type Assault = { team: number; members: Soldier[]; state: "rally" | "move" | "storm"; since: number; /** the rally point, on the field */ at: [number, number] };

const RALLY_L = -90; // where they gather, from the other headquarters' front wall (m)
const MOST = 110; // never waits for more than this many
const WAIT = 32; // nor longer than this (s)
const MOVE = 30; // the longest the whole force waits beside its doors (s)
const AGAIN = 20; // a survivor of an assault joins the next one after this (s)
const START = 30; // the first gathering is not before this (s): the opening is fought across the middle
/** the ring round the building: half-width, and its reach in front of and behind the middle (l = 10) */
const RX = 32, FRONT = 28, BACK = 17;
/** the doors, as the ring's angle: front, the two sides, and the back */
const DOORS = [0, -Math.PI / 2, Math.PI / 2, Math.PI];

type Point = [number, number]; // x across, l from the front wall
// (behind, there is little room before the field ends, so no spreading outward there)
const ringAt = (a: number, out = 0): Point => [Math.sin(a) * (RX + out), 10 - Math.cos(a) * (Math.cos(a) > 0 ? FRONT + out : BACK + out * 0.2)];
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** round the ring from one angle to another, the short way, never across the building */
const arc = (from: number, to: number, out = 0): Point[] => {
  const d = turnTo(from, to), n = Math.max(1, Math.ceil(Math.abs(d) / 0.5));
  return Array.from({ length: n }, (_, i) => ringAt(from + (d * (i + 1)) / n, out));
};

/** the i-th at a door: the way to its place beside it, and the way in */
function doorWays(door: number, i: number): { stack: Point[]; storm: Point[] } {
  const s = i % 2 ? 1 : -1, k = (i >> 1) % 9, row = Math.floor(i / 18) * 2.2;
  if (door === 0) return {
    stack: [[s * 3.5, -10 - row], [s * (3.8 + k * 0.9), -3 - row]],
    storm: [[s * 1.2, -2.2], [s * 1.8, 2], [s * (3.5 + (k % 5)), 7.5 + (k % 4) * 1.2]],
  };
  if (door === 3) return {
    stack: [[s * 4, 26], [s * (3.8 + k * 0.9), 22.4 + row]],
    storm: [[s * 1.2, 22], [s * 1, 17], [s * 0.8, 12.8], [s * 1, 10.6], [s * (3.5 + (k % 5)), 8.6]],
  };
  const x = door === 1 ? -1 : 1;
  return {
    stack: [[x * 27, 10], [x * (18.5 + row), 10 + s * (2.6 + k * 0.7)]],
    storm: [[x * 17, 10], [x * 13, 9.2], [x * (3.5 + (k % 5) * 1.3), 8.6]],
  };
}

export type SiegeNews = { team: number; kind: "gather" | "go"; strength: number; doors: number; flank: -1 | 0 | 1 };

export function createSiege(tell: (n: SiegeNews) => void, breach: (u: Soldier, at: [number, number]) => void) {
  const forces: Assault[] = [];
  /** how deep into the other half's headquarters, and how far out from one's own side of the field */
  const depth = (team: number, z: number) => (team === 1 ? z - MID_Z : MID_Z - z) - HQ_U;
  const own = (team: number, z: number) => (team === 0 ? z - MID_Z : MID_Z - z);
  const world = (team: number, way: Point[]): [number, number][] => way.map(([x, l]) => [x, sideZ(1 - team, HQ_U + l)]);

  function order(u: Soldier, p: SiegeOrder, way: Point[]) {
    p.way = world(u.team, way);
    p.retreat = true; p.hold = true; p.cover = null;
  }
  function free(p: SiegeOrder) {
    p.squad = undefined; p.hold = false; p.rush = false;
  }

  /** the flank with the fewest of them about it */
  function weakest(plans: Map<Soldier, SiegeOrder>, team: number): -1 | 0 | 1 {
    const there = [0, 0, 0];
    for (const u of plans.keys()) if (u.alive && u.team !== team && depth(team, u.z) > -90) there[u.x < -20 ? 0 : u.x > 20 ? 2 : 1]++;
    // (never quite predictable)
    const score = there.map((n) => n * (0.7 + Math.random() * 0.6));
    return (score.indexOf(Math.min(...score)) - 1) as -1 | 0 | 1;
  }

  /** the i-th place at the rally point, in ranks behind it */
  const spot = (sq: Assault, i: number): [number, number] => [sq.at[0] + ((i % 14) - 6.5) * 2.4, sq.at[1] + (sq.team === 0 ? 1 : -1) * Math.floor(i / 14) * 2.6];
  function rallyTo(u: Soldier, p: SiegeOrder, sq: Assault, i: number) {
    p.way = [spot(sq, i)];
    p.retreat = true; p.hold = true; p.cover = null;
  }
  function open(plans: Map<Soldier, SiegeOrder>, clock: number, team: number) {
    const flank = weakest(plans, team);
    const sq: Assault = { team, members: [], state: "rally", since: clock, at: [flank * 40, sideZ(1 - team, HQ_U + RALLY_L)] };
    forces.push(sq);
    tell({ team, kind: "gather", strength: 0, doors: 0, flank });
    return sq;
  }

  /** `all`: ordered to, so those still back by their own lines and those out at the flags come too */
  function enlist(plans: Map<Soldier, SiegeOrder>, clock: number, team: number, held: boolean, all = false) {
    let sq = forces.find((f) => f.team === team && f.state === "rally");
    for (const [u, p] of plans) {
      if (!u.alive || u.team !== team || p.squad || p.defender || p.post || p.station || p.climb) continue;
      if (all) { p.flag = undefined; p.retreat = false; }
      else if (p.flag !== undefined || p.retreat) continue;
      if (p.stormed !== undefined && clock - p.stormed < AGAIN) continue;
      // (not those still behind their own lines: they come once they are out; nor those already in the building)
      if ((!all && own(team, u.z) > REAR_U - 10) || held || (Math.abs(u.x) < 18 && depth(team, u.z) > -4)) continue;
      sq ??= open(plans, clock, team);
      p.squad = sq;
      rallyTo(u, p, sq, sq.members.push(u) - 1);
    }
  }

  /** the whole force goes: split between as many doors as it is strong enough for */
  function launch(plans: Map<Soldier, SiegeOrder>, sq: Assault, clock: number) {
    const n = sq.members.length, flank = (sq.at[0] < -22 ? -1 : sq.at[0] > 22 ? 1 : 0) as -1 | 0 | 1;
    // many: every side at once; some: two sides, a pincer; a handful: one door, all together
    const near = flank < 0 ? 1 : flank > 0 ? 2 : 0;
    const doors = n >= 40 ? [0, 1, 2, 3] : n >= 22 ? [0, near || (Math.random() < 0.5 ? 1 : 2), 3] : n >= 10 ? (flank ? [0, near] : [1, 2]) : [near];
    sq.state = "move"; sq.since = clock;
    sq.members.forEach((u, i) => {
      const p = plans.get(u)!, door = doors[i % doors.length], at = Math.floor(i / doors.length);
      const from = Math.max(-1, Math.min(1, u.x / RX));
      order(u, p, [...(door ? arc(from, DOORS[door], (at % 3) * 3) : []), ...doorWays(door, at).stack]);
      // (one still about its own headquarters goes round the building, not into it)
      const back = own(sq.team, u.z), s = u.x < 0 ? -1 : 1;
      if (back > HQ_U - 8) p.way.unshift(...(back > HQ_U + 18 ? [[s * 34, sideZ(sq.team, HQ_U + 22)] as [number, number]] : []), [s * 34, sideZ(sq.team, HQ_U - 16)]);
    });
    tell({ team: sq.team, kind: "go", strength: n, doors: doors.length, flank });
  }

  function storm(plans: Map<Soldier, SiegeOrder>, sq: Assault, clock: number) {
    sq.state = "storm"; sq.since = clock;
    const told = new Set<number>();
    sq.members.forEach((u) => {
      const p = plans.get(u)!;
      // whichever door it has ended up by
      const l = depth(sq.team, u.z), door = Math.abs(u.x) > 15 ? (u.x < 0 ? 1 : 2) : l > 10 ? 3 : 0;
      const at = Math.floor(Math.random() * 18), way = doorWays(door, at).storm;
      // grenades in at each door first
      if (!told.has(door)) {
        told.add(door);
        for (let g = 0; g < 3; g++) breach(u, world(sq.team, [[way[1][0] + (Math.random() - 0.5) * 6, way[1][1] + (Math.random() - 0.5) * 3]])[0]);
      }
      order(u, p, way);
      p.rush = true; p.stormed = clock;
    });
  }

  function update(plans: Map<Soldier, SiegeOrder>, clock: number, holds: (team: number) => boolean) {
    for (const team of [0, 1]) if (clock > START) enlist(plans, clock, team, holds(team));
    for (let n = forces.length - 1; n >= 0; n--) {
      const sq = forces[n];
      sq.members = sq.members.filter((u) => u.alive && plans.get(u)?.squad === sq);
      if (!sq.members.length) { forces.splice(n, 1); continue; }
      const there = sq.members.filter((u) => !plans.get(u)!.way.length).length;
      if (sq.state === "rally") {
        // (those still on their way fall in as they come: the order to go takes them all)
        // how many it can hope for: those with it and those of its side still on their way out
        let afield = 0;
        for (const [u, p] of plans) if (u.alive && u.team === sq.team && !p.post && !p.defender && p.flag === undefined && (!p.squad || p.squad === sq)) afield++;
        const want = Math.max(3, Math.min(MOST, Math.ceil(afield * 0.7)));
        if (there >= want || (clock - sq.since > WAIT && there >= Math.min(3, sq.members.length))) {
          launch(plans, sq, clock);
        }
      } else if (sq.state === "move") {
        if (there >= sq.members.length * 0.75 || clock - sq.since > MOVE) storm(plans, sq, clock);
      } else {
        for (const u of sq.members) { const p = plans.get(u)!; if (!p.way.length || clock - sq.since > 14) free(p); }
      }
    }
  }

  /** go now, with everyone who can */
  function attack(plans: Map<Soldier, SiegeOrder>, clock: number, team: number) {
    for (const p of plans.values()) if (p.stormed !== undefined) p.stormed = -AGAIN;
    enlist(plans, clock, team, false, true);
    for (const sq of forces) if (sq.team === team && sq.state === "rally" && sq.members.length) launch(plans, sq, clock);
  }
  /** break up what a side has gathered */
  function drop(plans: Map<Soldier, SiegeOrder>, team: number) {
    for (let n = forces.length - 1; n >= 0; n--) {
      if (forces[n].team !== team) continue;
      for (const u of forces[n].members) { const p = plans.get(u); if (p?.squad === forces[n]) free(p); }
      forces.splice(n, 1);
    }
  }

  return {
    update, attack, drop,
    /** everyone is on its own again */
    clear(plans?: Map<Soldier, SiegeOrder>) {
      if (plans) for (const p of plans.values()) if (p.squad) free(p);
      forces.length = 0;
    },
  };
}
