import { COVER, HALF_X, HALF_Z, MID_Z } from "./cover";

/**
 * Finding the way on the ground: the field in 1 m cells, and for a set of goals the walking distance to the nearest of
 * them from every cell (a flood out from the goals). A soldier steps toward the neighbour that is closer, so it goes
 * round walls and in at doors.
 */

const W = HALF_X * 2, H = HALF_Z * 2;
const NONE = 0xffff;
const NEXT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
const col = (x: number) => Math.max(0, Math.min(W - 1, Math.floor(x + HALF_X)));
const row = (z: number) => Math.max(0, Math.min(H - 1, Math.floor(z - MID_Z + HALF_Z)));

const blocked = new Uint8Array(W * H);
/** after the walls are laid */
export function layNav() {
  blocked.fill(0);
  const R = 0.3;
  for (const b of COVER) {
    if (b.slab || (b.y ?? 0) >= 1.6 || b.h <= 0.5) continue;
    for (let j = row(b.z - b.d / 2 - R); j <= row(b.z + b.d / 2 + R); j++)
      for (let i = col(b.x - b.w / 2 - R); i <= col(b.x + b.w / 2 + R); i++) blocked[j * W + i] = 1;
  }
}

export function createFlow() {
  const dist = new Uint16Array(W * H).fill(NONE);
  const queue = new Int32Array(W * H);
  return {
    toward(goals: [number, number][]) {
      dist.fill(NONE);
      let head = 0, tail = 0;
      for (const [x, z] of goals) {
        const k = row(z) * W + col(x);
        if (dist[k]) { dist[k] = 0; queue[tail++] = k; }
      }
      while (head < tail) {
        const k = queue[head++], i = k % W, j = (k - i) / W, d = dist[k] + 1;
        for (let n = 0; n < 4; n++) {
          const a = i + NEXT[n][0], b = j + NEXT[n][1];
          if (a < 0 || b < 0 || a >= W || b >= H) continue;
          const m = b * W + a;
          if (!blocked[m] && dist[m] > d) { dist[m] = d; queue[tail++] = m; }
        }
      }
    },
    /** the unit step from (x, z) toward the nearest goal, into `out`; false at the goal or with no way */
    step(x: number, z: number, out: { x: number; z: number }) {
      const i = col(x), j = row(z);
      let best = dist[j * W + i], bx = 0, bz = 0;
      for (const [di, dj] of NEXT) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= W || b >= H) continue;
        // (no cutting a wall's corner)
        if (di && dj && (blocked[j * W + a] || blocked[b * W + i])) continue;
        const d = dist[b * W + a];
        if (d < best) { best = d; bx = a - HALF_X + 0.5 - x; bz = b + MID_Z - HALF_Z + 0.5 - z; }
      }
      const len = Math.hypot(bx, bz);
      if (!len) return false;
      out.x = bx / len; out.z = bz / len;
      return true;
    },
  };
}
