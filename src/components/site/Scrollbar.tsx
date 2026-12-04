"use client";

import { useEffect, useRef } from "react";
import { scrollToY } from "./scroll";
import s from "./scrollbar.module.css";

const SIZE = 12;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The page's scrollbar: a hairline track with one orange square that travels it.
 * Drag the square, or click the track, to scroll. The native bar is hidden in globals.css.
 */
export default function Scrollbar() {
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const read = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const tr = track.current!, th = thumb.current!, rd = read.current!;
    let raf = 0, drag = false;

    const place = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - innerHeight;
      const p = max > 0 ? clamp(scrollY / max) : 0;
      th.style.translate = `0 ${p * (tr.clientHeight - SIZE)}px`;
      rd.textContent = `${String(Math.round(p * 100)).padStart(3, "0")}%`;
      tr.dataset.empty = String(max <= 0);
    };
    const req = () => { if (!raf) raf = requestAnimationFrame(place); };

    const moveTo = (clientY: number) => {
      const r = tr.getBoundingClientRect();
      const p = clamp((clientY - r.top - SIZE / 2) / (r.height - SIZE));
      scrollToY(p * (document.documentElement.scrollHeight - innerHeight));
    };
    const down = (e: PointerEvent) => {
      drag = true;
      tr.dataset.drag = "true";
      tr.setPointerCapture(e.pointerId);
      moveTo(e.clientY);
    };
    const move = (e: PointerEvent) => { if (drag) moveTo(e.clientY); };
    const up = (e: PointerEvent) => {
      drag = false;
      delete tr.dataset.drag;
      if (tr.hasPointerCapture(e.pointerId)) tr.releasePointerCapture(e.pointerId);
    };

    place();
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", req);
    // the page grows as images and sections arrive
    const ro = new ResizeObserver(req);
    ro.observe(document.body);
    tr.addEventListener("pointerdown", down);
    tr.addEventListener("pointermove", move);
    tr.addEventListener("pointerup", up);
    tr.addEventListener("pointercancel", up);

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", req);
      removeEventListener("resize", req);
      ro.disconnect();
      tr.removeEventListener("pointerdown", down);
      tr.removeEventListener("pointermove", move);
      tr.removeEventListener("pointerup", up);
      tr.removeEventListener("pointercancel", up);
    };
  }, []);

  return (
    <div ref={track} className={s.track} data-hot aria-hidden>
      <div ref={thumb} className={s.thumb}>
        <span ref={read} className={s.read}>000%</span>
      </div>
    </div>
  );
}
