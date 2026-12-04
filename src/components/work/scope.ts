import type { WorkItem } from "@/types/work";

/**
 * A project's "signal": a deterministic trace generated from its data, drawn on canvas.
 * Same project → same waveform, every time.
 */

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const rng = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Mode = "wave" | "steps" | "speech" | "field";
export type Signal = {
  id: string; // hex readout
  mode: Mode;
  harm: { f: number; a: number; ph: number; sp: number }[];
  noise: number;
  dots: { x: number; y: number }[];
  /** y(x, t) in -1..1 */
  y: (x: number, t: number) => number;
};

export function signalOf(w: WorkItem): Signal {
  const h = hash(w.slug);
  const r = rng(h);
  const mode: Mode = w.slug === "ekspertiza" ? "steps" : w.slug === "adu-ai-advisor" ? "speech" : w.slug === "ai-center" ? "field" : "wave";
  const n = 2 + (w.stack.length % 3) + (w.tier === "selected" ? 1 : 0);
  const harm = Array.from({ length: n }, (_, k) => ({
    f: 0.8 + r() * (w.tier === "selected" ? 7 : 4) * (k + 1) * 0.6,
    a: (0.35 + r() * 0.5) / (k + 1),
    ph: r() * Math.PI * 2,
    sp: (r() - 0.5) * 2.4,
  }));
  const norm = harm.reduce((s, x) => s + x.a, 0);
  const noise = w.tier === "archive" ? 0.04 : 0.08;
  const dots = Array.from({ length: 90 }, () => ({ x: r(), y: (r() - 0.5) * 1.7 }));

  const wave = (x: number, t: number) => harm.reduce((s, q) => s + q.a * Math.sin(Math.PI * 2 * (q.f * x) + q.ph + t * q.sp), 0) / norm;
  const jitter = (x: number, t: number) => noise * Math.sin(x * 210 + t * 9 + h) * Math.sin(x * 77 - t * 5);

  const y =
    mode === "steps"
      ? // five desks: the level climbs one step per desk; small activity on each plateau
        (x: number, t: number) => {
          const k = x * 6, i = Math.floor(k), f = k - i;
          const ease = f < 0.18 ? 1 - (1 - f / 0.18) ** 3 : 1;
          const lvl = Math.min(5, i - 1 + ease);
          return -0.85 + (Math.max(0, lvl) / 5) * 1.7 + 0.04 * Math.sin(x * 90 + t * 6) * (f > 0.18 ? 1 : 0);
        }
      : mode === "speech"
        ? // conversation: bursts of carrier, question / answer
          (x: number, t: number) => {
            const env = Math.max(0, Math.sin(x * Math.PI * 5 + 0.4 + t * 0.6)) ** 2 * (0.6 + 0.4 * Math.sin(x * 9 + h));
            return env * Math.sin(x * 140 + t * 7) * 0.9 + 0.12 * wave(x, t);
          }
        : w.kind === "E-commerce"
          ? // squared-off: a till that is either open or shut
            (x: number, t: number) => Math.tanh(4 * wave(x, t)) * 0.7 + jitter(x, t)
          : w.kind === "Corporate" || w.kind === "One-page" || w.kind === "Institute"
            ? // ramps: a sawtooth riding the harmonics
              (x: number, t: number) => (((x * (2 + harm[0].f) + t * 0.08 + harm[0].ph) % 1) * 2 - 1) * 0.45 + wave(x, t) * 0.4 + jitter(x, t)
            : w.kind === "Conference" || w.kind === "Platform"
              ? // pulses
                (x: number, t: number) => (Math.sin(Math.PI * 2 * (x * (5 + harm[0].f) + t * 0.1)) > 0.82 ? 0.8 : -0.15) + jitter(x, t)
              : (x: number, t: number) => wave(x, t) * 0.82 + jitter(x, t);

  return { id: "0x" + (h & 0xffff).toString(16).toUpperCase().padStart(4, "0"), mode, harm, noise, dots, y };
}

const BONE = "232 230 225";
const SIG = "255 77 0";

/** Draw one frame. p = draw-in progress (0..1), hot = hovered, px = pointer x (0..1) or null. */
export function drawScope(c: CanvasRenderingContext2D, W: number, H: number, s: Signal, t: number, p: number, hot: boolean, px: number | null, dense: boolean) {
  c.clearRect(0, 0, W, H);
  const dpr = c.getTransform().a || 1;
  const lw = 1 / dpr;

  // graticule
  c.lineWidth = lw;
  c.strokeStyle = `rgb(${BONE} / 0.06)`;
  c.beginPath();
  const cx = dense ? 10 : 6, cy = dense ? 6 : 4;
  for (let i = 1; i < cx; i++) { const x = Math.round((W * i) / cx) + 0.5 * lw; c.moveTo(x, 0); c.lineTo(x, H); }
  for (let i = 1; i < cy; i++) { const y = Math.round((H * i) / cy) + 0.5 * lw; c.moveTo(0, y); c.lineTo(W, y); }
  c.stroke();
  c.strokeStyle = `rgb(${BONE} / 0.12)`;
  c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();

  const amp = H * 0.36;
  const end = W * p;
  const steps = Math.max(60, Math.round(W / 2));

  if (s.mode === "field") {
    for (const d of s.dots) {
      if (d.x * W > end) continue;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.3 + d.x * 40));
      c.fillStyle = `rgb(${BONE} / ${0.18 * tw})`;
      c.fillRect(d.x * W, H / 2 - d.y * amp * 0.9, 1.4, 1.4);
    }
  }

  const trace = (alpha: number, off: number, width: number, color: string) => {
    c.beginPath();
    for (let k = 0; k <= steps; k++) {
      const x = (k / steps) * W;
      if (x > end) break;
      const yy = H / 2 - s.y(k / steps, t + off) * amp;
      if (k) c.lineTo(x, yy); else c.moveTo(x, yy);
    }
    c.lineWidth = width;
    c.strokeStyle = `rgb(${color} / ${alpha})`;
    c.stroke();
  };

  if (dense) trace(0.16, 1.7, 1, BONE);
  c.save();
  if (hot) { c.shadowColor = `rgb(${SIG} / 0.7)`; c.shadowBlur = 10; }
  trace(hot ? 1 : 0.85, 0, dense ? 1.5 : 1.25, hot ? SIG : BONE);
  c.restore();

  // write head while drawing in
  if (p < 1) {
    const yy = H / 2 - s.y(p, t) * amp;
    c.fillStyle = `rgb(${SIG})`;
    c.fillRect(end - 3, yy - 3, 6, 6);
  }
  // probe under the pointer
  if (px !== null && p >= 1) {
    const x = px * W, yy = H / 2 - s.y(px, t) * amp;
    c.strokeStyle = `rgb(${BONE} / 0.25)`;
    c.lineWidth = lw;
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke();
    c.fillStyle = `rgb(${SIG})`;
    c.fillRect(x - 3.5, yy - 3.5, 7, 7);
  }
}
