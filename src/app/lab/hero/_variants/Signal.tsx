"use client";

import { useEffect, useRef } from "react";
import s from "./signal.module.css";
import i from "@/components/hero/intro.module.css";
import { Chars, reducedMotion, useIntro, type HeroProps } from "@/components/hero/intro";

/**
 * B — Signal. Typographic: the name fills the width, split by a live
 * oscilloscope trace. A pulse travels the line and leaves it lit in signal
 * orange; the cursor disturbs the trace where it passes.
 */
export default function Signal({ data, play }: HeroProps) {
  const root = useRef<HTMLElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);

  useIntro(root, play, (tl) => {
    tl.fromTo("[data-char]", { yPercent: 110, y: 0 }, { yPercent: 0, y: 0, duration: 1.3, ease: "expo.out", stagger: 0.035 })
      .fromTo("[data-draw]", { scaleX: 0 }, { scaleX: 1, duration: 1.4, ease: "expo.inOut" }, 0.25)
      .to("[data-in]", { opacity: 1, duration: 0.9, stagger: 0.06 }, 0.6);
  });

  useEffect(() => scope(cv.current!), []);

  return (
    <section id="index" ref={root} className={`${s.root} ${i.intro}`}>
      <div className={s.top} data-in>
        <span>00 — Index</span>
        <span className={s.mid}>{data.role}</span>
        <span><i className={s.dot} /> Available · Baku</span>
      </div>

      <h1 className={s.name} aria-label={`${data.first} ${data.last}`}>
        <Chars text={data.first.toUpperCase()} className={s.l1} />
        <span className={s.scope} data-draw aria-hidden>
          <canvas ref={cv} />
          <span className={s.ch}>CH.01 — automation → intelligence</span>
        </span>
        <Chars text={data.last.toUpperCase()} className={s.l2} />
      </h1>

      <div className={s.bottom}>
        <p className={s.tagline} data-in>
          <span>{data.tagline[0]}</span> {data.tagline[1]}
        </p>
        <dl className={s.spec}>
          <div data-in><dt>Role</dt><dd>{data.role}</dd></div>
          <div data-in><dt>Unit</dt><dd>{data.unit}</dd></div>
          <div data-in><dt>Core stack</dt><dd>{data.stack.slice(0, 4).join(" · ")}</dd></div>
          <div data-in><dt>Origin</dt><dd>{data.origin}</dd></div>
        </dl>
      </div>
    </section>
  );
}

/** The oscilloscope trace. Returns a cleanup. */
function scope(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const css = getComputedStyle(canvas);
  const FG = "rgb(232 230 225 / 0.32)", SIG = css.getPropertyValue("--signal").trim() || "#ff4d00";
  let w = 0, h = 0, raf = 0, visible = true;
  const mouse = { x: -999, hover: 0, target: 0 };
  const still = reducedMotion();

  const fit = () => {
    // layout size, not the bounding box: the strip starts at scaleX(0) for the intro
    const d = Math.min(devicePixelRatio, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * d; canvas.height = h * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
  };
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (w / (r.width || w));
    mouse.target = Math.abs(e.clientY - (r.top + r.height / 2)) < 220 ? 1 : 0;
  };
  const onLeave = () => (mouse.target = 0);

  const yAt = (x: number, t: number, head: number) => {
    const mid = h / 2;
    let y = Math.sin(x * 0.031 + t * 1.3) * 1.4 + Math.sin(x * 0.083 - t * 2.1) * 0.9;
    const dp = (x - head) / 70;
    y += Math.exp(-dp * dp) * Math.sin((x - head) * 0.16) * h * 0.32;
    const dm = (x - mouse.x) / 46;
    y += Math.exp(-dm * dm) * Math.sin(x * 0.32 + t * 9) * h * 0.22 * mouse.hover;
    return mid + y;
  };

  const draw = (now: number) => {
    const t = still ? 0 : now / 1000;
    mouse.hover += (mouse.target - mouse.hover) * 0.08;
    ctx.clearRect(0, 0, w, h);
    // graticule
    ctx.fillStyle = "rgb(232 230 225 / 0.14)";
    for (let x = 0; x < w; x += 24) ctx.fillRect(x, h / 2 - (x % 120 === 0 ? 4 : 1.5), 1, x % 120 === 0 ? 8 : 3);
    // the pulse sweeps left → right; the trace behind it is lit
    const period = 4.2, span = w + 300;
    const head = still ? w * 0.62 : ((t % period) / period) * span - 150;
    ctx.lineWidth = 1.25;
    ctx.lineJoin = "round";
    const seg = (from: number, to: number, color: string) => {
      ctx.beginPath();
      for (let x = from; x <= to; x += 2) { const y = yAt(x, t, head); if (x === from) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    const cut = Math.max(0, Math.min(w, Math.round(head / 2) * 2));
    if (cut > 0) seg(0, cut, SIG);
    if (cut < w) seg(cut, w, FG);
    // head marker
    if (head > 0 && head < w) {
      ctx.fillStyle = SIG;
      ctx.fillRect(head - 2, yAt(head, t, head) - 2, 4, 4);
    }
    if (visible && !still) raf = requestAnimationFrame(draw);
  };

  fit();
  const ro = new ResizeObserver(() => { fit(); if (still) draw(0); });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    cancelAnimationFrame(raf);
    if (visible) raf = requestAnimationFrame(draw);
  });
  io.observe(canvas);
  addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerleave", onLeave);
  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
    removeEventListener("pointermove", onMove); document.removeEventListener("pointerleave", onLeave);
  };
}
