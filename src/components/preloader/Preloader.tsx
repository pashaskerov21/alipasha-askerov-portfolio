"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import s from "./preloader.module.css";
import { tunnelEngine, type BootStation } from "./tunnel";

export type PreloaderData = {
  /** the Pipeline stations, oldest first: one ring each (no counts are shown, so the copy never goes stale) */
  stations: BootStation[];
};

type Props = {
  data: PreloaderData;
  /** Start revealing the page underneath; the preloader stays mounted until onDone. */
  onReveal: () => void;
  /** Preloader finished; unmount it. */
  onDone: () => void;
};

/**
 * Simulated load progress: bursts and pauses, like real asset loading.
 * TODO: drive from real readiness (fonts, WebGL, hero assets).
 */
function fakeProgress(onUpdate: (p: number) => void, scale = 1) {
  const o = { p: 0 };
  const tl = gsap.timeline();
  const steps: [to: number, dur: number, hold: number][] = [
    [23, 0.6, 0.15],
    [41, 0.5, 0.25],
    [67, 0.7, 0.1],
    [84, 0.5, 0.35],
    [100, 0.6, 0],
  ];
  for (const [to, d, h] of steps) {
    tl.to(o, { p: to, duration: d * scale, ease: "power2.out", onUpdate: () => onUpdate(o.p) });
    if (h) tl.to({}, { duration: h * scale });
  }
  return tl;
}

const pad3 = (p: number) => String(Math.round(p)).padStart(3, "0");

/**
 * Boot sequence — the Pipeline as a tunnel. While the page loads, the camera flies ring to ring
 * through the career (schooling, then each job), the readout naming each station as it passes.
 * At 100% the last ring (the job now) lights up; the camera then accelerates through it, the view
 * widens and the dust streaks, and the page shows through as the hero gathers the name.
 */
export default function Preloader({ data, onReveal, onDone }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const pctEl = useRef<HTMLSpanElement>(null);
  const statusEl = useRef<HTMLSpanElement>(null);
  const codeEl = useRef<HTMLSpanElement>(null);
  const passEl = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = root.current!, list = data.stations;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const phone = matchMedia("(max-width: 760px)").matches;
    const name = (i: number) => {
      const st = list[i];
      codeEl.current!.textContent = st ? st.code : "";
      passEl.current!.textContent = st ? `${st.period} · ${st.title}` : "Entering the pipeline";
    };
    const eng = tunnelEngine(cv.current!, list, { phone, still, onStation: name });
    // without WebGL the boot still runs, on its readout alone
    const state = eng?.state ?? { p: 0, warp: 0 };
    const ui = el.querySelectorAll("[data-ui]");
    const reticle = el.querySelector("[data-reticle]");
    const bg = el.querySelector("[data-bg]");
    const lock = () => { statusEl.current!.textContent = "Signal locked"; };

    const tl = gsap.timeline();
    if (still) {
      // reduced motion: no flight; the tunnel stands at the job now, then the page fades in
      state.p = 1;
      pctEl.current!.textContent = "100";
      lock();
      tl.fromTo(ui, { opacity: 0 }, { opacity: 1, duration: 0.3 })
        .to({}, { duration: 0.6 })
        .call(onReveal)
        .to([bg, cv.current, ui, reticle], { opacity: 0, duration: 0.6 })
        .call(onDone);
    } else {
      tl.fromTo(ui, { opacity: 0 }, { opacity: 1, duration: 0.6 })
        // 1 — flight: load progress moves the camera ring to ring
        .add(fakeProgress((p) => { state.p = p / 100; pctEl.current!.textContent = pad3(p); }, 0.95), 0.1)
        // 2 — arrival: the camera settles before the job now, which lights up
        .call(lock)
        .to({}, { duration: 0.5 })
        // 3 — exit: accelerate through the last ring; the page shows through as we pass it
        .to(state, { warp: 1, duration: 1.7, ease: "power2.in" })
        .to(ui, { opacity: 0, duration: 0.4 }, "<0.2")
        .to(reticle, { opacity: 0, scale: 4, duration: 0.8, ease: "power2.in" }, "<")
        .call(onReveal, [], "<0.7")
        .to(bg, { opacity: 0, duration: 0.9, ease: "power2.out" }, "<")
        .to(cv.current, { opacity: 0, duration: 0.8, ease: "power2.in" }, "<0.35")
        .call(onDone);
    }

    return () => { tl.kill(); eng?.dispose(); };
  }, [data.stations, onReveal, onDone]);

  return (
    <div ref={root} className={s.root} aria-hidden>
      <i className={s.bg} data-bg />
      <canvas ref={cv} className={s.canvas} />
      <i className={s.reticle} data-reticle />
      <div className={`${s.row} ${s.top}`} data-ui>
        <span><span className={s.signal}>●</span> <span ref={statusEl}>Tracing the pipeline</span></span>
        <span className={s.meta}>Portfolio · Baku · v2</span>
      </div>
      <div className={`${s.row} ${s.bot}`} data-ui>
        <span className={s.status}>
          <span ref={codeEl} className={s.signal} /> <span ref={passEl} className={s.fg}>Entering the pipeline</span>
        </span>
        <span className={`${s.fg} ${s.pct}`}><span ref={pctEl}>000</span> %</span>
      </div>
    </div>
  );
}
