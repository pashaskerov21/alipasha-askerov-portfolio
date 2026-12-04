"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import s from "./preloader.module.css";
import { sphereEngine, traverseEngine } from "./engines";

export type PreloaderData = {
  projects: number;
  skills: number;
  roles: number;
  titles: string[];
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
 * Boot sequence: fly through the project archive while loading; on arrival the
 * space condenses into a sphere in one movement, tightens, and bursts into its
 * atoms, scattering across the screen as the page shows through.
 */
export default function Preloader({ data, onReveal, onDone }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const flyCv = useRef<HTMLCanvasElement>(null);
  const sphCv = useRef<HTMLCanvasElement>(null);
  const pctEl = useRef<HTMLSpanElement>(null);
  const statusEl = useRef<HTMLSpanElement>(null);
  const passEl = useRef<HTMLSpanElement>(null);
  const unitEl = useRef<HTMLSpanElement>(null);
  const convEl = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = root.current!, titles = data.titles;
    const fly = traverseEngine(flyCv.current!, titles, (i) => {
      unitEl.current!.textContent = `${String(i + 1).padStart(2, "0")} / ${titles.length} — ${titles[i]}`;
    });
    const sphere = sphereEngine(sphCv.current!);
    const ui = el.querySelectorAll("[data-ui]");

    const tl = gsap.timeline();
    tl.fromTo(ui, { opacity: 0 }, { opacity: 1, duration: 0.8 })
      // 1 — flight: speed follows load progress
      .add(fakeProgress((p) => { fly.cam.v = 3 + Math.pow(p / 100, 2) * 18; pctEl.current!.textContent = pad3(p); }, 1.05), 0.1)
      // 2 — arrival: brake, the flight fades out, the sphere forms in a single movement
      .call(() => {
        statusEl.current!.textContent = "Latent space";
        passEl.current!.hidden = true;
        convEl.current!.hidden = false;
      })
      .to(fly.cam, { v: 0.4, duration: 1.4, ease: "power3.out" })
      .to(flyCv.current, { opacity: 0, duration: 1.1, ease: "power2.in" }, "<")
      .to(el.querySelector("[data-reticle]"), { opacity: 0, duration: 0.4 }, "<")
      .fromTo(sphCv.current, { opacity: 0 }, { opacity: 1, duration: 0.6 }, "<0.15")
      .to(sphere.u.uProgress, { value: 1, duration: 1.9, ease: "power3.inOut" }, "<")
      // 3 — tension: the sphere tightens and spins up, then bursts into its atoms and the page shows through
      .to(sphere.u.uShrink, { value: 1, duration: 1.1, ease: "power3.in" }, "+=0.3")
      .to(sphere.motion, { spin: 5, duration: 1.1, ease: "power2.in" }, "<")
      .to(ui, { opacity: 0, duration: 0.4 }, "<0.5")
      .call(onReveal)
      .to(sphere.u.uBurst, { value: 1, duration: 3, ease: "expo.out" })
      .to(sphere.motion, { spin: 0.3, duration: 1.6, ease: "power2.out" }, "<")
      .to(el.querySelector("[data-bg]"), { opacity: 0, duration: 0.9, ease: "power2.out" }, "<0.05")
      .to(sphere.u.uFade, { value: 1, duration: 2.6, ease: "power2.in" }, "<0.1")
      .call(onDone);

    return () => { tl.kill(); fly.dispose(); sphere.dispose(); };
  }, [data.titles, onReveal, onDone]);

  return (
    <div ref={root} className={s.root} aria-hidden>
      <i className={s.bg} data-bg />
      <canvas ref={flyCv} className={s.canvas} />
      <canvas ref={sphCv} className={s.canvas} style={{ opacity: 0 }} />
      <i className={s.reticle} data-reticle />
      <div className={`${s.row} ${s.top}`} data-ui>
        <span><span className={s.signal}>●</span> <span ref={statusEl}>Traversing archive</span></span>
        <span className={s.meta}>{data.projects} units · {data.skills} modules · {data.roles} roles</span>
      </div>
      <div className={`${s.row} ${s.bot}`} data-ui>
        <span className={s.status}>
          <span ref={passEl}>Passing <span ref={unitEl} className={s.fg}>—</span></span>
          <span ref={convEl} hidden>Converging — sampling {data.projects} units</span>
        </span>
        <span className={`${s.fg} ${s.pct}`}><span ref={pctEl}>000</span> %</span>
      </div>
    </div>
  );
}
