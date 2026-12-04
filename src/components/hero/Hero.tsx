"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import s from "./hero.module.css";
import i from "./intro.module.css";
import { reducedMotion, useIntro, type HeroProps } from "./intro";
import { latentArchiveEngine } from "./engine";
import Network from "./Network";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Hero — "Latent Archive". The scattered atoms from the preloader condense
 * into the name. Scrolling holds the hero in place while the name's points
 * lift off and arc onto a turning sphere, where one brighter point per
 * project waits to be read: identity first, then the body of work.
 */
export default function Hero({ data, play }: HeroProps) {
  const root = useRef<HTMLElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const eng = useRef<ReturnType<typeof latentArchiveEngine>>(null);
  // tweened by the intro, read by the shader; lives here because the intro can run before the engine exists
  const form = useRef({ value: 0 });
  const [sel, setSel] = useState(-1);
  const total = data.projects.length;

  useEffect(() => {
    const el = root.current!;
    const e = latentArchiveEngine(cv.current!, {
      lines: [data.first.toUpperCase(), data.last.toUpperCase()],
      units: total,
      form: form.current,
      onPick: setSel,
    });
    e.onTag((x, y, a) => {
      const t = tag.current!;
      t.style.transform = `translate(${x}px, ${y}px)`;
      t.style.opacity = String(a);
      t.dataset.flip = String(x > t.parentElement!.clientWidth * 0.62);
    });
    eng.current = e;

    // the hero is pinned while it scrolls: progress 0 → 1 drives name → sphere
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
      e.u.uMorph.value = smooth(0.06, 0.72, p);
      el.style.setProperty("--a", String(1 - smooth(0.02, 0.2, p)));
      el.style.setProperty("--b", String(smooth(0.62, 0.86, p)));
      el.dataset.archive = String(p > 0.7);
    };
    const req = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", req);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", req); removeEventListener("resize", req); e.dispose(); eng.current = null; };
  }, [data.first, data.last, total]);

  useIntro(root, play, (tl) => {
    tl.fromTo(form.current, { value: 0 }, { value: 1, duration: 2.6, ease: "expo.out" })
      .to("[data-in]", { opacity: 1, duration: 1, stagger: 0.07 }, 0.7)
      .fromTo("[data-draw]", { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: "expo.inOut" }, 0.9)
      .call(() => eng.current?.live(), [], 1);
  });
  useEffect(() => {
    if (play && reducedMotion()) { gsap.set(form.current, { value: 1 }); eng.current?.live(); }
  }, [play]);

  const counts = Object.entries(
    data.projects.reduce<Record<string, number>>((m, p) => ((m[p.category] = (m[p.category] ?? 0) + 1), m), {}),
  ).sort((a, b) => b[1] - a[1]);
  const p = data.projects[sel];

  return (
    <section id="index" ref={root} className={`${s.root} ${i.intro}`}>
      <div className={s.sticky}>
        <Network />
        <canvas ref={cv} className={s.canvas} aria-hidden />
        <h1 className={i.sr}>{data.first} {data.last} — {data.role}</h1>

        <div className={s.top} data-in>
          <span>00 — Index</span>
          <span className={s.hint}>
            <span className={s.ha}>Latent field · move to disturb</span>
            <span className={s.hb}>Archive · drag to turn</span>
          </span>
        </div>

        {/* name stage */}
        <div className={s.layerA}>
          <p className={s.tagline} data-in>
            <span>{data.tagline[0]}</span><br />{data.tagline[1]}
          </p>
          <i className={s.rule} data-draw />
          <dl className={s.spec}>
            <div data-in><dt>Role</dt><dd>{data.role}</dd></div>
            <div data-in><dt>Unit</dt><dd>{data.unit}</dd></div>
            <div data-in><dt>Core stack</dt><dd>{data.stack.slice(0, 4).join(" · ")}</dd></div>
            <div data-in className={s.cue}><dt>Scroll</dt><dd>Into the archive <span>↓</span></dd></div>
          </dl>
        </div>

        {/* archive stage */}
        <div className={s.layerB}>
          <p className={s.kicker}>01 — Archive</p>
          <p className={s.big}>{total} units shipped.</p>
          <p className={s.mix}>
            {counts.map(([c, n]) => (
              <span key={c}><b>{n}</b> {c}</span>
            ))}
          </p>
          <a href="#work" className={s.enter}>Enter the archive <span>↓</span></a>
        </div>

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
      </div>
    </section>
  );
}
