"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import Image from "next/image";
import WorkData, { WORK_ERAS } from "@/data/Work";
import Info from "@/data/Information";
import type { WorkItem, WorkTier, WorkStatus } from "@/types/work";
import k from "./kit.module.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);
export { gsap, ScrollTrigger, useGSAP };

export const WORK = WorkData;
export const ERAS = WORK_ERAS;
export const GITHUB = Info.social.github;
export const pad2 = (n: number) => String(n).padStart(2, "0");
/** Unit number, counted over the whole record (matches the hero sphere's "Unit 18 / 35"). */
export const unit = (w: WorkItem) => pad2(WORK.indexOf(w) + 1);
export const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export const TIERS: { id: WorkTier | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "selected", label: "Selected" },
  { id: "contribution", label: "Contributed" },
  { id: "archive", label: "Archive" },
  { id: "tool", label: "Own tools" },
];
export const count = (t: WorkTier | "all") => (t === "all" ? WORK.length : WORK.filter((w) => w.tier === t).length);

export const STATUS: Record<WorkStatus, string> = {
  live: "Live",
  store: "On the stores",
  internal: "Internal system",
  staging: "Staging build",
  offline: "Offline",
};

/**
 * A title whose letters rise from below on hover. Each letter sits in its own mask with a
 * copy parked just under it; `rise()` lifts both one step, so the copy takes the letter's
 * place, then snaps back invisibly. The mask is padded past the line box (top .12em,
 * bottom .24em) so ascenders, descenders and diacritics (g, p, ə, İ) are never clipped.
 */
export function Rise({ text, className, ref }: { text: string; className?: string; ref?: React.Ref<HTMLSpanElement> }) {
  return (
    <span ref={ref} className={`${k.rise} ${className ?? ""}`} aria-label={text}>
      {text.split(" ").map((word, i) => (
        <span key={i} aria-hidden>
          {i > 0 && " "}
          <span className={k.word}>
            {[...word].map((c, j) => (
              <span key={j} className={k.mask}><span className={k.gl} data-c={c} data-rise>{c}</span></span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

export function rise(el: HTMLElement | null) {
  if (!el || reduced()) return;
  const gl = el.querySelectorAll<HTMLElement>("[data-rise]");
  gsap.killTweensOf(gl);
  gsap.set(gl, { yPercent: 0 });
  gsap.to(gl, {
    yPercent: -100,
    duration: 0.62,
    ease: "power3.inOut",
    stagger: Math.min(0.028, 0.42 / gl.length),
    onComplete: () => gsap.set(gl, { yPercent: 0 }),
  });
}

/**
 * A capture in the house treatment: graphite monochrome, and
 * its own colour when `on` (hover / in focus). HUD text sits in the corners.
 */
export function Shot({ src, alt, w = 1440, h = 900, sizes, on, hud, className, priority }: {
  src: string; alt: string; w?: number; h?: number; sizes: string; on?: boolean;
  hud?: [string?, string?]; className?: string; priority?: boolean;
}) {
  return (
    <figure className={`${k.shot} ${className ?? ""}`} data-on={on ? "" : undefined} style={{ aspectRatio: `${w} / ${h}` }}>
      <Image src={src} alt={alt} fill sizes={sizes} quality={90} className={k.img} priority={priority} />
      {hud && (
        <figcaption className={k.hud} aria-hidden>
          <span>{hud[0]}</span>
          <span>{hud[1]}</span>
        </figcaption>
      )}
      <i className={k.crop} aria-hidden />
    </figure>
  );
}

/** A one-colour SVG logo painted in the current text colour (CSS mask). */
export function Mark({ src, label, ratio, className }: { src: string; label: string; ratio: number; className?: string }) {
  return <span role="img" aria-label={label} className={`${k.mark} ${className ?? ""}`} style={{ aspectRatio: ratio, maskImage: `url(${src})`, WebkitMaskImage: `url(${src})` }} />;
}
export const EKSPERTIZA_RATIO = 110.758 / 19.3146;

/** Status as a square glyph + word. */
export function Status({ s, short }: { s: WorkStatus; short?: boolean }) {
  return (
    <span className={k.status} data-s={s}>
      <i aria-hidden />
      {short ? (s === "store" ? "Stores" : s === "internal" ? "Internal" : STATUS[s]) : STATUS[s]}
    </span>
  );
}

/** External links of a project. */
export function Links({ w, className }: { w: WorkItem; className?: string }) {
  if (!w.links.length) return null;
  return (
    <span className={`${k.links} ${className ?? ""}`}>
      {w.links.map((l) => (
        <a key={l.href} href={l.href} {...(l.href.startsWith("/") ? {} : { target: "_blank", rel: "noreferrer" })}>{l.label} ↗</a>
      ))}
    </span>
  );
}

/** Fade-and-rise for every [data-reveal] child as it scrolls in. */
export function useReveal(scope: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useGSAP(() => {
    if (reduced()) return;
    const els = gsap.utils.toArray<HTMLElement>("[data-reveal]", scope.current);
    gsap.set(els, { autoAlpha: 0, y: 28 });
    ScrollTrigger.batch(els, {
      start: "top 92%",
      once: true,
      onEnter: (b) => gsap.to(b, { autoAlpha: 1, y: 0, duration: 0.9, ease: "expo.out", stagger: 0.06, overwrite: true }),
    });
  }, { scope, dependencies: deps, revertOnUpdate: true });
}

/** Put on a hover target: every Shot inside turns to colour while hovered / focused. */
export const HOT = k.hot;
