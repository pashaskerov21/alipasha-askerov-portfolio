"use client";

import { useEffect, useRef } from "react";
import s from "./network.module.css";

type Path = { pts: [number, number][]; seg: number[]; len: number };
type Pulse = { p: Path; t: number; v: number; tail: number };

/** The point `d` px along a path. */
function at(p: Path, d: number): [number, number] {
  d = Math.max(0, d);
  let k = 0;
  while (k < p.seg.length && d > p.seg[k]) { d -= p.seg[k]; k++; }
  if (k >= p.seg.length) return p.pts[p.pts.length - 1];
  const a = p.pts[k], b = p.pts[k + 1], f = d / p.seg[k];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/**
 * The hero's backdrop, from the Control Room concept: a node grid that lights up
 * around the cursor, circuit-like pipes, and orange signal pulses travelling along them.
 * Draws only while it is on screen; under reduced motion it paints one still frame.
 */
export default function Network() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const cx = cv.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const light = innerWidth < 768 || matchMedia("(hover: none)").matches;
    const G = light ? 64 : 56;

    let W = 0, H = 0, cols = 0, rows = 0, paths: Path[] = [], pulses: Pulse[] = [];
    const mouse = { x: -9999, y: -9999 };

    const build = () => {
      const dpr = light ? 1 : Math.min(devicePixelRatio, 2);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(W / G) + 1; rows = Math.ceil(H / G) + 1;
      paths = [];
      const count = Math.round(W / (light ? 110 : 70));
      for (let i = 0; i < count; i++) {
        let x = -1, y = Math.floor(Math.random() * rows);
        const pts: [number, number][] = [[x * G, y * G]];
        while (x < cols) {
          if (Math.random() < 0.62) x += 1 + Math.floor(Math.random() * 3);
          else {
            const ny = Math.max(0, Math.min(rows - 1, y + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 2))));
            if (ny === y) continue;
            y = ny;
          }
          pts.push([x * G, y * G]);
        }
        const seg: number[] = [];
        let len = 0;
        for (let k = 1; k < pts.length; k++) {
          const d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
          seg.push(d); len += d;
        }
        paths.push({ pts, seg, len });
      }
      pulses = paths.map((p) => ({ p, t: Math.random() * p.len, v: 70 + Math.random() * 160, tail: 90 + Math.random() * 160 }));
    };

    const draw = (dt: number) => {
      cx.clearRect(0, 0, W, H);
      const r = cv.getBoundingClientRect();
      const mx = mouse.x - r.left, my = mouse.y - r.top;
      // node grid
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const x = i * G, y = j * G, k = Math.max(0, 1 - Math.hypot(x - mx, y - my) / 180);
          if (k > 0) {
            cx.fillStyle = `rgba(255,77,0,${0.25 + k * 0.75})`;
            const sz = 1 + k * 3;
            cx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
          } else {
            cx.fillStyle = "rgba(232,230,225,.16)";
            cx.fillRect(x - 0.5, y - 0.5, 1, 1);
          }
        }
      }
      // pipes
      cx.lineWidth = 1;
      cx.strokeStyle = "rgba(232,230,225,.07)";
      for (const p of paths) {
        cx.beginPath();
        p.pts.forEach((q, i) => (i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])));
        cx.stroke();
      }
      // signal pulses
      for (const sg of pulses) {
        sg.t += sg.v * dt;
        if (sg.t - sg.tail > sg.p.len) sg.t = 0;
        const N = 14;
        for (let i = 0; i < N; i++) {
          const a = at(sg.p, sg.t - sg.tail * (i / N)), b = at(sg.p, sg.t - sg.tail * ((i + 1) / N));
          cx.strokeStyle = `rgba(255,77,0,${(1 - i / N) * 0.85})`;
          cx.beginPath(); cx.moveTo(a[0], a[1]); cx.lineTo(b[0], b[1]); cx.stroke();
        }
        const h = at(sg.p, sg.t);
        cx.fillStyle = "#ff4d00";
        cx.fillRect(h[0] - 2, h[1] - 2, 4, 4);
      }
      // read-out ring around the cursor
      if (mx > -999) {
        cx.strokeStyle = "rgba(255,77,0,.35)";
        cx.setLineDash([2, 6]);
        cx.beginPath(); cx.arc(mx, my, 180, 0, Math.PI * 2); cx.stroke();
        cx.setLineDash([]);
      }
    };

    build();
    if (still) { draw(0); const onSize = () => { build(); draw(0); }; addEventListener("resize", onSize); return () => removeEventListener("resize", onSize); }

    let raf = 0, last = 0, visible = true;
    const frame = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      draw(dt);
      raf = requestAnimationFrame(frame);
    };
    const run = () => { if (!raf && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });
    io.observe(cv);
    const onMove = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; };
    const onLeave = () => { mouse.x = mouse.y = -9999; };
    const onResize = () => build();
    addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", run);
    run();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", run);
    };
  }, []);

  return <canvas ref={ref} className={s.net} aria-hidden />;
}
