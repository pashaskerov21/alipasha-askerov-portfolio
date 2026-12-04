"use client";

import { useEffect, useMemo, useRef } from "react";
import type { WorkItem } from "@/types/work";
import { gsap, reduced } from "./kit";
import { drawScope, signalOf } from "./scope";

/** Shared frame loop: only visible scopes that need motion are drawn each tick. */
const live = new Set<() => void>();
let ticking = false;
const tick = () => { live.forEach((f) => f()); };

/**
 * A project's trace on canvas: draws in when it enters the viewport; animates while hovered
 * (or always, if `always`). A probe follows the pointer over the parent element.
 */
export default function Trace({ w, hot, dense, always, className }: { w: WorkItem; hot: boolean; dense?: boolean; always?: boolean; className?: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const st = useRef({ p: 0, t: 0, px: null as number | null, hot: false, vis: false, W: 0, H: 0, redraw: () => {} });
  const sig = useMemo(() => signalOf(w), [w]);

  useEffect(() => { st.current.hot = hot; st.current.redraw(); }, [hot]);

  useEffect(() => {
    const c = cv.current!;
    const ctx = c.getContext("2d")!;
    const S = st.current;
    const still = reduced();
    const paint = () => drawScope(ctx, S.W, S.H, sig, S.t, S.p, S.hot, S.px, !!dense);
    const size = () => {
      const r = Math.min(devicePixelRatio || 1, 2);
      S.W = c.clientWidth; S.H = c.clientHeight;
      c.width = Math.round(S.W * r); c.height = Math.round(S.H * r);
      ctx.setTransform(r, 0, 0, r, 0, 0);
      paint();
    };
    S.redraw = paint;
    const frame = () => {
      if (!S.vis) return;
      const moving = !still && (always || S.hot || S.p < 1);
      if (!moving && S.px === null) return;
      if (moving) S.t += S.hot ? 0.022 : 0.009;
      paint();
    };
    const ro = new ResizeObserver(size);
    ro.observe(c);
    let drawn = false;
    const io = new IntersectionObserver(([e]) => {
      S.vis = e.isIntersecting;
      if (S.vis && !drawn) {
        drawn = true;
        if (still) { S.p = 1; paint(); }
        else gsap.to(S, { p: 1, duration: dense ? 1.8 : 1.1, ease: "power2.inOut", delay: 0.15, onUpdate: paint });
      }
    }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(c);
    live.add(frame);
    if (!ticking) { ticking = true; gsap.ticker.add(tick); }
    const move = (e: PointerEvent) => { const b = c.getBoundingClientRect(); S.px = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)); };
    const leave = () => { S.px = null; paint(); };
    const host = c.parentElement!;
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    return () => {
      ro.disconnect(); io.disconnect(); live.delete(frame);
      gsap.killTweensOf(S);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      if (!live.size) { gsap.ticker.remove(tick); ticking = false; }
    };
  }, [sig, dense, always]);

  return <canvas ref={cv} className={className} aria-hidden />;
}
