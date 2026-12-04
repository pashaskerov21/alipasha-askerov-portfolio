"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import s from "./latent.module.css";
import i from "@/components/hero/intro.module.css";
import { reducedMotion, useIntro, type HeroProps } from "@/components/hero/intro";
import { latentEngine } from "./latentEngine";

/**
 * A — Latent. The name is a field of ~14k points (5k on phones) that
 * condenses out of the scattered atoms the preloader leaves behind. The
 * cursor (or a finger) parts the points; scrolling releases them back into
 * the field.
 */
export default function Latent({ data, play }: HeroProps) {
  const root = useRef<HTMLElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const eng = useRef<ReturnType<typeof latentEngine>>(null);
  // tweened by the intro, read by the shader; lives here because the intro can run before the engine exists
  const form = useRef({ value: 0 });

  useEffect(() => {
    const e = latentEngine(cv.current!, [data.first.toUpperCase(), data.last.toUpperCase()], form.current);
    eng.current = e;
    const onScroll = () => {
      const p = Math.min(1, Math.max(0, scrollY / innerHeight));
      e.u.uScatter.value = p * p;
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => { removeEventListener("scroll", onScroll); e.dispose(); eng.current = null; };
  }, [data.first, data.last]);

  useIntro(root, play, (tl) => {
    tl.fromTo(form.current, { value: 0 }, { value: 1, duration: 2.6, ease: "expo.out" })
      .to("[data-in]", { opacity: 1, duration: 1, stagger: 0.07 }, 0.7)
      .fromTo("[data-draw]", { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: "expo.inOut" }, 0.9);
  });
  // reduced motion: useIntro skips the timeline, so form the name at once
  useEffect(() => { if (play && reducedMotion()) gsap.set(form.current, { value: 1 }); }, [play]);

  return (
    <section id="index" ref={root} className={`${s.root} ${i.intro}`}>
      <canvas ref={cv} className={s.canvas} aria-hidden />
      <h1 className={i.sr}>{data.first} {data.last} — {data.role}</h1>

      <div className={s.top} data-in>
        <span>00 — Index</span>
        <span className={s.hint}>Latent field · move to disturb</span>
      </div>

      <div className={s.bottom}>
        <p className={s.tagline} data-in>
          <span>{data.tagline[0]}</span><br />{data.tagline[1]}
        </p>
        <i className={s.rule} data-draw />
        <dl className={s.spec}>
          <div data-in><dt>Role</dt><dd>{data.role}</dd></div>
          <div data-in><dt>Unit</dt><dd>{data.unit}</dd></div>
          <div data-in><dt>Core stack</dt><dd>{data.stack.slice(0, 4).join(" · ")}</dd></div>
          <div data-in className={s.cue}><dt>Scroll</dt><dd>Enter the archive <span>↓</span></dd></div>
        </dl>
      </div>
    </section>
  );
}
