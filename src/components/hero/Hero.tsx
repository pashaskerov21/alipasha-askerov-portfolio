"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import Link from "next/link";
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
 * Hero — "Latent Archive". Scattered atoms, revealed as the boot flight exits, condense
 * into the name. Scrolling holds the hero in place while the name wraps round a globe,
 * turns, and dissolves into the archive sphere: one brighter point per project, grouped
 * in regions by kind of work. The kinds listed beside it light their region; a project
 * point opens its file. Identity first, then the body of work.
 */
export default function Hero({ data, play }: HeroProps) {
  const root = useRef<HTMLElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const eng = useRef<ReturnType<typeof latentArchiveEngine>>(null);
  // tweened by the intro, read by the shader; lives here because the intro can run before the engine exists
  const form = useRef({ value: 0 });
  const [sel, setSel] = useState(-1);
  const [cat, setCat] = useState(-1);

  // the kinds of work in the archive, most common first (named, not counted); each project's kind as an index
  const { kinds, cats } = useMemo(() => {
    const n = data.projects.reduce<Record<string, number>>((m, p) => ((m[p.category] = (m[p.category] ?? 0) + 1), m), {});
    const kinds = Object.entries(n).sort((a, b) => b[1] - a[1]).map(([c]) => c);
    return { kinds, cats: data.projects.map((p) => kinds.indexOf(p.category)) };
  }, [data.projects]);
  const slugs = useRef(data.projects.map((p) => p.slug));
  // the list: how the last press came (a tap toggles a region; a mouse lights it on hover) and what a tap lit
  const press = useRef("mouse");
  const tapped = useRef(-1);

  useEffect(() => {
    const el = root.current!;
    const e = latentArchiveEngine(cv.current!, {
      lines: [data.first.toUpperCase(), data.last.toUpperCase()],
      cats,
      form: form.current,
      onPick: setSel,
      onCat: setCat,
      // the Work section opens the file (it owns the drawer)
      onOpen: (k) => dispatchEvent(new CustomEvent("work:open", { detail: slugs.current[k] })),
    });
    e.onTag((x, y, a) => {
      const t = tag.current!;
      t.style.transform = `translate(${x}px, ${y}px)`;
      t.style.opacity = String(a);
      t.dataset.flip = String(x > t.parentElement!.clientWidth * 0.62);
    });
    eng.current = e;

    // phones: the sphere sits above the archive text, so tell the engine how much room that text takes
    const box = el.querySelector<HTMLElement>("[data-sticky]")!;
    const top = el.querySelector<HTMLElement>("[data-top]")!;
    const text = el.querySelector<HTMLElement>("[data-archive-text]")!;
    const measure = () => {
      const b = box.getBoundingClientRect();
      // the text spans the screen only in the phone layout (under the sphere)
      if (text.getBoundingClientRect().width < b.width * 0.6) return e.clear(0, 0);
      e.clear(top.getBoundingClientRect().bottom - b.top + 12, b.bottom - text.getBoundingClientRect().top + 16);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(box); ro.observe(text);
    measure();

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
    return () => { ro.disconnect(); cancelAnimationFrame(raf); removeEventListener("scroll", req); removeEventListener("resize", req); e.dispose(); eng.current = null; };
  }, [data.first, data.last, cats]);

  useIntro(root, play, (tl) => {
    tl.fromTo(form.current, { value: 0 }, { value: 1, duration: 2.6, ease: "expo.out" })
      .to("[data-in]", { opacity: 1, duration: 1, stagger: 0.07 }, 0.7)
      .fromTo("[data-draw]", { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: "expo.inOut" }, 0.9)
      .call(() => eng.current?.live(), [], 1);
  });
  useEffect(() => {
    if (play && reducedMotion()) { gsap.set(form.current, { value: 1 }); eng.current?.live(); }
  }, [play]);

  const p = data.projects[sel];
  const light = (k: number) => eng.current?.highlight(k);

  return (
    <section id="index" ref={root} className={`${s.root} ${i.intro}`}>
      <div className={s.sticky} data-sticky>
        <Network />
        <canvas ref={cv} className={s.canvas} aria-hidden />
        <h1 className={i.sr}>{data.first} {data.last} — {data.role}</h1>

        <div className={s.top} data-in data-top>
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
          {/* phones have no header link: the playground (a firing range) is offered here */}
          <Link href="/playground" className={s.play} data-in><i className={s.tri} /> Playground · Range</Link>
        </div>

        {/* archive stage */}
        <div className={s.layerB} data-archive-text>
          <p className={s.kicker}>01 — Archive</p>
          {/* no numbers here: the copy stays true as projects are added */}
          <p className={s.big}>From brief to launch.</p>
          <p className={s.mix}>
            {/* each kind lights its region on the sphere (hover / focus; a tap toggles it) */}
            {kinds.slice(0, 6).map((c, k) => (
              <button
                key={c}
                type="button"
                className={s.kind}
                data-rest={k >= 4 ? "" : undefined}
                data-on={cat === k ? "" : undefined}
                onPointerEnter={(e) => e.pointerType === "mouse" && light(k)}
                onPointerLeave={(e) => e.pointerType === "mouse" && light(-1)}
                onPointerDown={(e) => { press.current = e.pointerType; }}
                onFocus={(e) => e.currentTarget.matches(":focus-visible") && light(k)}
                onBlur={() => { tapped.current = -1; light(-1); }}
                onClick={() => { if (press.current !== "mouse") { tapped.current = tapped.current === k ? -1 : k; light(tapped.current); } }}
              >
                {c}
              </button>
            ))}
            {kinds.length > 4 && <span className={s.more}>and more</span>}
          </p>
          <a href="#work" className={s.enter}>Enter the archive <span>↓</span></a>
        </div>

        <div ref={tag} className={s.tag} aria-live="polite">
          <i className={s.ring} />
          {p && (
            <div className={s.label} key={sel}>
              <span className={s.unit}>Archive</span>
              <b>{p.title}</b>
              <span className={s.cat}>{p.category}</span>
              <span className={s.go}><span className={s.goM}>Click to open</span><span className={s.goT}>Tap again to open</span> ↗</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
