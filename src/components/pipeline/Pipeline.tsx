"use client";

import { useEffect, useRef, useState } from "react";
import { decode, useKinetic } from "@/components/motion/kinetic";
import { STATIONS, stamp } from "@/components/pipeline/data";
import { gsap, useGSAP, reduced } from "@/components/work/kit";
import s from "./pipeline.module.css";

const DIGITS = Array.from({ length: 10 }, (_, i) => i);

/** A year in four rolling drums: each digit is a 0–9 strip moved to its value, centred in a drum sized to that digit. */
function Year({ y }: { y: number }) {
  return (
    <span className={s.year} aria-label={String(y)}>
      {[...String(y)].map((d, i) => (
        <span key={i} className={s.drum} aria-hidden>
          {/* the drum is as wide as the digit it shows (a "1" is narrow), not the widest of 0–9 */}
          <span className={s.size}>{d}</span>
          <span className={s.strip} style={{ "--n": Number(d) } as React.CSSProperties}>
            {DIGITS.map((n) => <span key={n}>{n}</span>)}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * 02 Pipeline — "Odometer" (chosen from the Pipeline prototypes). The section pins; a big year rolls over like a meter while each station's file
 * slides up and stacks on the last one. Ticks below count the stations.
 */
export default function Pipeline() {
  const root = useRef<HTMLElement>(null);
  const [i, setI] = useState(0);
  const x = STATIONS[i];
  const seen = useRef(i);
  useKinetic(root);

  // the readout decodes each time the station changes (keyed below, so each code is a fresh element)
  useEffect(() => {
    if (seen.current === i || reduced()) return;
    seen.current = i;
    const tw = gsap.utils.toArray<HTMLElement>("[data-readout]", root.current).map((el) => decode(el, 0.6));
    return () => tw.forEach((t) => t.kill());
  }, [i]);

  useGSAP(() => {
    const el = root.current!;
    const panels = gsap.utils.toArray<HTMLElement>("[data-panel]", el);
    if (reduced()) { el.setAttribute("data-still", ""); return; }

    gsap.set(panels.slice(1), { yPercent: 110 });
    const n = panels.length;
    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: el.querySelector("[data-pin]"),
        start: "top top",
        end: () => `+=${(n - 1) * innerHeight * 0.9}`,
        pin: true,
        scrub: 0.8,
        onUpdate: (t) => setI(Math.min(n - 1, Math.round(t.progress * (n - 1)))),
      },
    });
    panels.forEach((p, k) => {
      if (!k) return;
      tl.to(p, { yPercent: 0, duration: 1 }, k - 1);
      // everything below the new file sinks back one step and darkens (a shade, not opacity: the files stay solid)
      panels.slice(0, k).forEach((q, j) => tl.to(q, { scale: 1 - (k - j) * 0.05, y: -(k - j) * 18, "--shade": Math.min(0.9, (k - j) * 0.45), duration: 1 }, k - 1));
    });
  }, { scope: root });

  return (
    <section id="pipeline" ref={root} className={s.sec}>
      <div className={s.pin} data-pin>
        <div className={s.left}>
          <p className={s.kicker}><span className={s.sig}>■</span> <span data-decode>02 — Pipeline</span></p>
          <Year y={Math.floor(x.from)} />
          <p className={`${s.mono} ${s.now}`}>
            <b key={x.code} data-readout>{x.code}</b><span key={`t-${x.code}`} data-readout>{stamp(x.from)} → {x.to ? stamp(x.to) : "now"}</span>
            {x.status === "live" && <span className={s.live}>● Running</span>}
          </p>
          <ol className={s.ticks} aria-hidden>
            {STATIONS.map((t, k) => <li key={t.id} data-on={k <= i ? "" : undefined} data-now={k === i ? "" : undefined}><span>{t.code}</span></li>)}
          </ol>
        </div>

        <div className={s.deck}>
          {STATIONS.map((t, k) => (
            <article key={t.id} className={s.panel} data-panel data-lane={t.lane} style={{ zIndex: k + 1 }}>
              <header className={`${s.mono} ${s.bar}`}>
                <span>File {String(k + 1).padStart(2, "0")} / {String(STATIONS.length).padStart(2, "0")}</span>
                <span>{t.lane === "edu" ? "Input" : "Station"} · {t.period}</span>
              </header>
              <h3 className={s.h3}>{t.title}</h3>
              <p className={s.sub}>{t.sub}</p>
              <p className={s.sum}>{t.summary}</p>
              {t.points.length > 0 && (
                <ol className={s.points}>
                  {t.points.slice(0, 3).map((p, j) => <li key={j}><span>{String(j + 1).padStart(2, "0")}</span>{p}</li>)}
                </ol>
              )}
              <footer className={s.foot}>
                {t.stack.length > 0 && <ul className={s.chips}>{t.stack.map((z) => <li key={z}>{z}</li>)}</ul>}
                {t.units > 0 && <a className={s.mono} href="#work">{t.units} units ↗</a>}
              </footer>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
