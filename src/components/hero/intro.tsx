"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";

export type HeroData = {
  first: string;
  last: string;
  role: string;
  unit: string;
  origin: string;
  stack: string[];
  tagline: [string, string];
  /** the archive on the sphere; `slug` opens the project's file in the Work section */
  projects: { title: string; category: string; slug: string }[];
};

export type HeroProps = {
  data: HeroData;
  /** Start the intro. False while the preloader is still covering the page. */
  play: boolean;
};

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Runs the hero's intro once `play` turns true. Elements marked data-in / data-char
 * start hidden in CSS (intro.module.css); with reduced motion they are simply shown.
 */
export function useIntro(scope: React.RefObject<HTMLElement | null>, play: boolean, build: (tl: gsap.core.Timeline) => void) {
  useGSAP(
    () => {
      if (!play) return;
      if (reducedMotion()) {
        gsap.set(scope.current!.querySelectorAll("[data-in], [data-char], [data-draw]"), { opacity: 1, yPercent: 0, y: 0, scaleX: 1 });
        return;
      }
      build(gsap.timeline());
    },
    { scope, dependencies: [play] },
  );
}

/** Splits a word into masked characters for a rise-in. */
export function Chars({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className} style={{ display: "block", overflow: "hidden", paddingBottom: "0.04em" }}>
      {[...text].map((c, i) => (
        <span key={i} data-char style={{ display: "inline-block" }}>{c}</span>
      ))}
    </span>
  );
}
