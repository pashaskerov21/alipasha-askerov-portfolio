"use client";

import { useEffect, useRef, useState } from "react";
import s from "./twosystems.module.css";
import i from "@/components/hero/intro.module.css";
import { Chars, reducedMotion, useIntro, type HeroProps } from "@/components/hero/intro";

/**
 * C — Two Systems. The story hook as a diagram: a process-control loop
 * (sensors → I/O → PLC → actuators, the degree) rearranges itself into a
 * neural network (the work now). Signals keep flowing through both. It
 * cycles on its own; the switch below lets the visitor flip it.
 */
export default function TwoSystems({ data, play }: HeroProps) {
  const root = useRef<HTMLElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const ctl = useRef<ReturnType<typeof diagram>>(null);
  const [mode, setMode] = useState<0 | 1>(0);

  useEffect(() => {
    const d = diagram(cv.current!, setMode);
    ctl.current = d;
    return () => { d.dispose(); ctl.current = null; };
  }, []);

  useIntro(root, play, (tl) => {
    tl.fromTo("[data-char]", { yPercent: 110, y: 0 }, { yPercent: 0, y: 0, duration: 1.2, ease: "expo.out", stagger: 0.03 })
      .to("[data-in]", { opacity: 1, duration: 0.9, stagger: 0.07 }, 0.35)
      .call(() => ctl.current?.start(), [], 0.2);
  });
  useEffect(() => { if (play && reducedMotion()) ctl.current?.start(); }, [play]);

  const pick = (m: 0 | 1) => ctl.current?.set(m);

  return (
    <section id="index" ref={root} className={`${s.root} ${i.intro}`}>
      <div className={s.text}>
        <p className={s.kicker} data-in>00 — Index</p>
        <h1 className={s.name} aria-label={`${data.first} ${data.last}`}>
          <Chars text={data.first} />
          <Chars text={data.last} />
        </h1>
        <p className={s.tagline} data-in>
          <span className={mode === 0 ? s.on : undefined}>{data.tagline[0]}</span>{" "}
          <span className={mode === 1 ? s.on : undefined}>{data.tagline[1]}</span>
        </p>
        <dl className={s.spec}>
          <div data-in><dt>Now</dt><dd>{data.role}, {data.unit}</dd></div>
          <div data-in><dt>Then</dt><dd>{data.origin}</dd></div>
          <div data-in><dt>Core stack</dt><dd>{data.stack.slice(0, 4).join(" · ")}</dd></div>
        </dl>
      </div>

      <figure className={s.fig} data-in>
        <canvas ref={cv} className={s.canvas} aria-hidden />
        <figcaption className={s.switch} role="radiogroup" aria-label="Diagram mode">
          <button type="button" role="radio" aria-checked={mode === 0} onClick={() => pick(0)}>
            <b>2018</b> Process control
          </button>
          <button type="button" role="radio" aria-checked={mode === 1} onClick={() => pick(1)}>
            <b>2026</b> Neural systems
          </button>
        </figcaption>
      </figure>
    </section>
  );
}

/* ------------------------------------------------------------------ */

type P = [number, number];
// nodes, in order: 3 sensors, 3 analog inputs + HMI, PLC + SCADA + historian + AO-1, AO-2 + 2 actuators
const TAGS = ["TT-101", "PT-102", "FT-103", "AI-1", "AI-2", "AI-3", "HMI", "PLC", "SCADA", "HIST", "AO-1", "AO-2", "FV-201", "M-202"];
const LOOP: P[] = [
  [0.08, 0.2], [0.08, 0.46], [0.08, 0.72],
  [0.3, 0.2], [0.3, 0.46], [0.3, 0.72], [0.54, 0.1],
  [0.54, 0.46], [0.54, 0.82], [0.3, 0.94], [0.76, 0.3],
  [0.76, 0.62], [0.94, 0.3], [0.94, 0.62],
];
const LOOP_EDGES: [number, number][] = [[0, 3], [1, 4], [2, 5], [3, 7], [4, 7], [5, 7], [7, 6], [7, 10], [7, 11], [10, 12], [11, 13], [7, 8], [8, 9]];
const LAYERS = [[0, 1, 2], [3, 4, 5, 6], [7, 8, 9, 10], [11, 12, 13]];
const NET: P[] = (() => {
  const out: P[] = [];
  LAYERS.forEach((L, li) => L.forEach((n, k) => (out[n] = [0.1 + li * 0.8 / 3, 0.52 + (k - (L.length - 1) / 2) * 0.2])));
  return out;
})();
const NET_EDGES: [number, number][] = LAYERS.slice(0, -1).flatMap((L, li) => L.flatMap((a) => LAYERS[li + 1].map((b) => [a, b] as [number, number])));

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function diagram(canvas: HTMLCanvasElement, onMode: (m: 0 | 1) => void) {
  const ctx = canvas.getContext("2d")!;
  const still = reducedMotion();
  let w = 0, h = 0, raf = 0, visible = true, running = false;
  let t = 0, goal: 0 | 1 = 0, auto = true, hold = 0, reveal = 0;
  const flash = new Float32Array(TAGS.length);
  const pulses: { e: number; s: number; net: boolean }[] = [];
  const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace";

  const fit = () => {
    const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio, 2);
    w = r.width; h = r.height;
    canvas.width = w * d; canvas.height = h * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
  };
  const pos = (n: number): P => {
    const k = ease(t), a = LOOP[n], b = NET[n];
    const pad = 18;
    return [pad + (a[0] + (b[0] - a[0]) * k) * (w - pad * 2), pad + (a[1] + (b[1] - a[1]) * k) * (h - pad * 2)];
  };
  // a loop wire runs orthogonally (horizontal, vertical, horizontal); a network edge is straight
  const along = (a: P, b: P, s: number, net: boolean): P => {
    if (net) return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
    const mx = (a[0] + b[0]) / 2;
    const l1 = Math.abs(mx - a[0]), l2 = Math.abs(b[1] - a[1]), l3 = Math.abs(b[0] - mx), L = l1 + l2 + l3 || 1;
    const d = s * L;
    if (d < l1) return [a[0] + Math.sign(mx - a[0]) * d, a[1]];
    if (d < l1 + l2) return [mx, a[1] + Math.sign(b[1] - a[1]) * (d - l1)];
    return [mx + Math.sign(b[0] - mx) * (d - l1 - l2), b[1]];
  };
  const wire = (a: P, b: P, net: boolean) => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    if (net) ctx.lineTo(b[0], b[1]);
    else { const mx = (a[0] + b[0]) / 2; ctx.lineTo(mx, a[1]); ctx.lineTo(mx, b[1]); ctx.lineTo(b[0], b[1]); }
    ctx.stroke();
  };

  const frame = (dt: number) => {
    reveal = Math.min(1, reveal + dt / 1.4);
    // auto-cycle: hold each system, then morph
    if (auto && !still) {
      hold += dt;
      if (hold > (goal === 0 ? 3.2 : 4.2)) { hold = 0; goal = goal ? 0 : 1; onMode(goal); }
    }
    t += Math.sign(goal - t) * Math.min(Math.abs(goal - t), dt / 1.6);
    const k = ease(t);

    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1;
    ctx.globalAlpha = reveal;
    // wires
    ctx.strokeStyle = `rgb(232 230 225 / ${0.22 * (1 - k)})`;
    if (k < 1) LOOP_EDGES.forEach(([a, b]) => wire(pos(a), pos(b), false));
    ctx.strokeStyle = `rgb(232 230 225 / ${0.12 * k})`;
    if (k > 0) NET_EDGES.forEach(([a, b]) => wire(pos(a), pos(b), true));

    // signals
    const net = k > 0.5, edges = net ? NET_EDGES : LOOP_EDGES;
    if (!still && pulses.length < (net ? 26 : 10) && Math.random() < dt * (net ? 22 : 7)) {
      // a signal starts at the inputs and is handed on when it arrives
      const starts = edges.map((e, j) => (e[0] <= 2 ? j : -1)).filter((j) => j >= 0);
      pulses.push({ e: starts[(Math.random() * starts.length) | 0], s: 0, net });
    }
    ctx.fillStyle = "#ff4d00";
    for (let j = pulses.length - 1; j >= 0; j--) {
      const p = pulses[j];
      const E = p.net ? NET_EDGES : LOOP_EDGES;
      if (p.net !== net) { pulses.splice(j, 1); continue; }
      p.s += dt * (p.net ? 1.5 : 0.9);
      const [a, b] = E[p.e];
      if (p.s >= 1) {
        flash[b] = 1;
        const next = E.map((e, q) => (e[0] === b ? q : -1)).filter((q) => q >= 0);
        if (next.length) { p.e = next[(Math.random() * next.length) | 0]; p.s = 0; } else pulses.splice(j, 1);
        continue;
      }
      const [x, y] = along(pos(a), pos(b), p.s, p.net);
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }

    // nodes: square instrument tags → round neurons
    ctx.font = `10px ${mono}`;
    ctx.textAlign = "center";
    for (let n = 0; n < TAGS.length; n++) {
      flash[n] = Math.max(0, flash[n] - dt * 2.2);
      const [x, y] = pos(n);
      const big = TAGS[n] === "PLC" ? (1 - k) * 10 : 0;
      const size = 11 + big - k * 1;
      ctx.beginPath();
      ctx.roundRect(x - size / 2, y - size / 2, size, size, (size / 2) * k);
      ctx.fillStyle = flash[n] > 0.01 ? `rgb(255 77 0 / ${0.25 + flash[n] * 0.75})` : "#0e0e0c";
      ctx.fill();
      ctx.strokeStyle = flash[n] > 0.01 ? "#ff4d00" : "rgb(232 230 225 / 0.7)";
      ctx.stroke();
      if (k < 0.98) {
        ctx.fillStyle = `rgb(232 230 225 / ${0.5 * (1 - k)})`;
        ctx.fillText(TAGS[n], x, y + size / 2 + 14);
      }
    }
    // layer captions in network mode
    if (k > 0.02) {
      ctx.fillStyle = `rgb(232 230 225 / ${0.45 * k})`;
      ["input", "hidden", "hidden", "output"].forEach((c, li) => {
        const [x] = pos(LAYERS[li][0]);
        ctx.fillText(c.toUpperCase(), x, h - 6);
      });
    }
    ctx.globalAlpha = 1;
  };

  let last = 0;
  const loop = (now: number) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    frame(dt);
    if (visible && running && !still) raf = requestAnimationFrame(loop);
  };
  const kick = () => { cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(loop); };

  fit();
  const ro = new ResizeObserver(() => { fit(); if (running) frame(0); });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && running) kick(); else cancelAnimationFrame(raf); });
  io.observe(canvas);

  return {
    start() { if (running) return; running = true; if (still) { reveal = 1; frame(0); } else kick(); },
    set(m: 0 | 1) {
      auto = false; goal = m; onMode(m);
      if (still) { t = m; frame(0); }
    },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); },
  };
}
