"use client";

import { useRef } from "react";
import Image from "next/image";
import Info from "@/data/Information";
import { CV, FACTS, KEYWORDS, LINKS, MANIFESTO, NAME, PORTRAIT, PRINCIPLES } from "./data";
import { gsap, useGSAP, reduced } from "@/components/work/kit";
import s from "./about.module.css";
import { useKinetic } from "@/components/motion/kinetic";

const now = Info.experience[0];

/**
 * 04 About — "Manifesto" with the studio portrait (chosen from the About prototypes). One paragraph in
 * large type is read into light as you scroll: each word from a ghost to bone, the key words to
 * signal orange. Under it three principles; then the facts and links, with the portrait beside
 * them at the same height. No counts anywhere, so the copy stays true as the record grows.
 */
export default function About() {
  const root = useRef<HTMLElement>(null);
  useKinetic(root);

  useGSAP(() => {
    if (reduced()) return;
    gsap.fromTo("[data-w]", { color: "rgb(232 230 225 / 0.12)" }, {
      color: (_i: number, el: HTMLElement) => (el.hasAttribute("data-key") ? "#ff4d00" : "#e8e6e1"),
      ease: "none", stagger: 0.1,
      scrollTrigger: { trigger: "[data-text]", start: "top 78%", end: "bottom 45%", scrub: 0.6 },
    });
    gsap.from("[data-rv]", { autoAlpha: 0, y: 28, duration: 1, ease: "expo.out", stagger: 0.08, scrollTrigger: { trigger: "[data-after]", start: "top 80%" } });
    gsap.from("[data-photo]", { autoAlpha: 0, y: 40, duration: 1.3, ease: "expo.out", scrollTrigger: { trigger: "[data-photo]", start: "top 85%" } });
  }, { scope: root });

  return (
    <section id="about" ref={root} className={s.sec}>
      <header className={s.head}>
        <p className={s.kicker}><span className={s.sig}>■</span> <span data-decode>04 — About</span></p>
      </header>

      <p className={s.text} data-text>
        {MANIFESTO.split(" ").map((w, i) => (
          <span key={i} data-w data-key={KEYWORDS.includes(w) ? "" : undefined}>{w} </span>
        ))}
      </p>

      <div className={s.after} data-after>
        <ol className={s.cols}>
          {PRINCIPLES.map((p, i) => (
            <li key={p.t} data-rv><span className={s.mono}>0{i + 1}</span><strong>{p.t}</strong><p>{p.d}</p></li>
          ))}
        </ol>

        <div className={s.foot}>
          <div className={s.info}>
            <dl className={s.facts} data-rv>{FACTS.map((f) => <div key={f.k}><dt>{f.k}</dt><dd>{f.v}</dd></div>)}</dl>
            <p className={s.links} data-rv>
              <a className={s.cv} href={CV} target="_blank" rel="noreferrer" data-mag>View CV ↗</a>
              {LINKS.map((l) => (
                <a key={l.short} href={l.href} target={l.href.startsWith("mailto:") ? undefined : "_blank"} rel="noreferrer">{l.label} ↗</a>
              ))}
            </p>
          </div>

          {/* the portrait takes the height of the facts + links beside it */}
          <div className={s.photo}>
            <figure className={s.fig} data-photo>
              <Image src={PORTRAIT.photo} alt={PORTRAIT.alt} fill sizes="(max-width: 900px) 100vw, 340px" />
              <figcaption className={s.over}><strong>{NAME}</strong><span>{now.position} · {Info.home.location.split(",")[0]}</span></figcaption>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}
