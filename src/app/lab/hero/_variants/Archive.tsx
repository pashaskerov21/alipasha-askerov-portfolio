"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import s from "./archive.module.css";
import i from "@/components/hero/intro.module.css";
import { Chars, reducedMotion, useIntro, type HeroProps } from "@/components/hero/intro";
import { archiveEngine } from "./archiveEngine";

/**
 * D — Archive. The preloader's sphere stays on as the hero: one brighter
 * point per project. Hover (or tap) a point to read the unit; drag to turn
 * the sphere. When idle it inspects the units on its own.
 */
export default function Archive({ data, play }: HeroProps) {
  const root = useRef<HTMLElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const eng = useRef<ReturnType<typeof archiveEngine>>(null);
  // tweened by the intro, read by the shader; lives here because the intro can run before the engine exists
  const form = useRef({ value: 0 });
  const [sel, setSel] = useState(-1);
  const total = data.projects.length;

  useEffect(() => {
    const e = archiveEngine(cv.current!, total, setSel, form.current);
    e.onTag((x, y, a) => {
      const el = tag.current!;
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.style.opacity = String(a);
      el.dataset.flip = String(x > el.parentElement!.clientWidth * 0.6);
    });
    eng.current = e;
    return () => { e.dispose(); eng.current = null; };
  }, [total]);

  useIntro(root, play, (tl) => {
    tl.fromTo(form.current, { value: 0 }, { value: 1, duration: 2.4, ease: "expo.out" })
      .fromTo("[data-char]", { yPercent: 110, y: 0 }, { yPercent: 0, y: 0, duration: 1.2, ease: "expo.out", stagger: 0.03 }, 0.2)
      .to("[data-in]", { opacity: 1, duration: 0.9, stagger: 0.07 }, 0.5)
      .call(() => eng.current?.live(), [], 1.4);
  });
  useEffect(() => {
    if (play && reducedMotion()) { gsap.set(form.current, { value: 1 }); eng.current?.live(); }
  }, [play]);

  const p = data.projects[sel];

  return (
    <section id="index" ref={root} className={`${s.root} ${i.intro}`}>
      <div className={s.stage}>
        <canvas ref={cv} className={s.canvas} aria-hidden />
        <div ref={tag} className={s.tag} aria-live="polite">
          <i className={s.ring} />
          {p && (
            <div className={s.label} key={sel}>
              <span className={s.unit}>Unit {String(sel + 1).padStart(2, "0")} / {total}</span>
              <b>{p.title}</b>
              <span className={s.cat}>{p.category}</span>
            </div>
          )}
        </div>
        <p className={s.hint} data-in>Drag to turn · hover a unit</p>
      </div>

      <div className={s.text}>
        <p className={s.kicker} data-in>00 — Index · Archive of {total} units</p>
        <h1 className={s.name} aria-label={`${data.first} ${data.last}`}>
          <Chars text={data.first.toUpperCase()} />
          <Chars text={data.last.toUpperCase()} />
        </h1>
        <p className={s.tagline} data-in>
          <span>{data.tagline[0]}</span> {data.tagline[1]}
        </p>
        <dl className={s.spec}>
          <div data-in><dt>Role</dt><dd>{data.role}</dd></div>
          <div data-in><dt>Unit</dt><dd>{data.unit}</dd></div>
          <div data-in><dt>Core stack</dt><dd>{data.stack.slice(0, 4).join(" · ")}</dd></div>
        </dl>
      </div>
    </section>
  );
}
