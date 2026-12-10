"use client";

import { useEffect, useRef } from "react";
import s from "./network.module.css";

/**
 * The hero's backdrop, from the Control Room concept: a precise square grid (graph paper)
 * whose lines and crossings light up orange around the cursor.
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

    let W = 0, H = 0, cols = 0, rows = 0, gx = 0, gy = 0;
    const mouse = { x: -9999, y: -9999 };

    const build = () => {
      const dpr = light ? 1 : Math.min(devicePixelRatio, 2);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(W / G) + 2; rows = Math.ceil(H / G) + 2;
      // the lattice is anchored: a horizontal line sits exactly on the header's bottom edge,
      // and a vertical line on the page's centre, so the grid reads symmetric with the bar and the layout
      const hb = document.querySelector("header")?.getBoundingClientRect().bottom ?? 48;
      const top = cv.getBoundingClientRect().top;
      gy = (((Math.round(hb - 1 - top) % G) + G) % G) - G;
      gx = (Math.round(W / 2) % G) - G;
    };

    const draw = () => {
      cx.clearRect(0, 0, W, H);
      const r = cv.getBoundingClientRect();
      const mx = mouse.x - r.left, my = mouse.y - r.top;
      const R = 200;
      // grid lines, each cell a perfect square; the base is quiet
      cx.lineWidth = 1;
      cx.strokeStyle = "rgba(232,230,225,.07)";
      cx.beginPath();
      for (let i = 0; i < cols; i++) { const x = Math.round(gx + i * G) + 0.5; cx.moveTo(x, 0); cx.lineTo(x, H); }
      for (let j = 0; j < rows; j++) { const y = Math.round(gy + j * G) + 0.5; cx.moveTo(0, y); cx.lineTo(W, y); }
      cx.stroke();
      if (mx < -999) return;
      // lines glow orange near the cursor, fading with distance
      for (let i = 0; i < cols; i++) {
        const x = Math.round(gx + i * G) + 0.5, dx = Math.abs(x - mx);
        if (dx >= R) continue;
        const h = Math.sqrt(R * R - dx * dx);
        const g = cx.createLinearGradient(0, my - h, 0, my + h);
        const a = (1 - dx / R) * 0.55;
        g.addColorStop(0, "rgba(255,77,0,0)"); g.addColorStop(0.5, `rgba(255,77,0,${a})`); g.addColorStop(1, "rgba(255,77,0,0)");
        cx.strokeStyle = g;
        cx.beginPath(); cx.moveTo(x, my - h); cx.lineTo(x, my + h); cx.stroke();
      }
      for (let j = 0; j < rows; j++) {
        const y = Math.round(gy + j * G) + 0.5, dy = Math.abs(y - my);
        if (dy >= R) continue;
        const w = Math.sqrt(R * R - dy * dy);
        const g = cx.createLinearGradient(mx - w, 0, mx + w, 0);
        const a = (1 - dy / R) * 0.55;
        g.addColorStop(0, "rgba(255,77,0,0)"); g.addColorStop(0.5, `rgba(255,77,0,${a})`); g.addColorStop(1, "rgba(255,77,0,0)");
        cx.strokeStyle = g;
        cx.beginPath(); cx.moveTo(mx - w, y); cx.lineTo(mx + w, y); cx.stroke();
      }
      // crossings pop as small squares
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const x = Math.round(gx + i * G) + 0.5, y = Math.round(gy + j * G) + 0.5, k = Math.max(0, 1 - Math.hypot(x - mx, y - my) / R);
          if (k <= 0) continue;
          cx.fillStyle = `rgba(255,77,0,${0.2 + k * 0.8})`;
          const sz = 1 + k * 3;
          cx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
        }
      }
    };

    build();
    if (still) { draw(); const onSize = () => { build(); draw(); }; addEventListener("resize", onSize); return () => removeEventListener("resize", onSize); }

    let raf = 0, visible = true;
    const frame = () => {
      raf = 0;
      if (!visible || document.hidden) return;
      draw();
      raf = requestAnimationFrame(frame);
    };
    const run = () => { if (!raf && visible && !document.hidden) { raf = requestAnimationFrame(frame); } };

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
