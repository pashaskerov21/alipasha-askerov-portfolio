"use client";

import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import s from "./kinetic.module.css";

gsap.registerPlugin(SplitText, ScrambleTextPlugin, ScrollTrigger, useGSAP);

/**
 * Type & Touch, site-wide. Mark elements and call useKinetic on their section:
 * - `data-decode`   kickers fade in as they scroll into view (the `decode()` helper still scrambles the pipeline readout)
 * - `data-assemble` the title assembles letter by letter; on desktop the letters near the pointer lift and turn orange
 * - `data-mag`      the button leans toward the pointer and springs back (it only moves: its shape stays)
 * Reduced motion: nothing moves. Touch screens: no hover effects, the entrances stay.
 */

// plain ASCII: the noise is inserted as HTML (so no < or >) and must exist in every font on the site
const NOISE = "01/_+:#=";
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

/** Scramble an element's text from noise into itself (its own text is kept, so a replay ends right). */
export function decode(el: HTMLElement, duration = 1.1) {
  const text = (el.dataset.text ??= el.textContent ?? "");
  return gsap.to(el, { duration, ease: "none", scrambleText: { text, chars: NOISE, speed: 0.6, revealDelay: duration * 0.25 } });
}

/** Letters near the pointer rise and turn orange, like a wave under the cursor. Returns the cleanup. */
function lift(title: HTMLElement, chars: HTMLElement[]) {
  const ys = chars.map((c) => gsap.quickTo(c, "y", { duration: 0.5, ease: "power3.out" }));
  const move = (e: PointerEvent) => {
    chars.forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const k = Math.max(0, 1 - Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) / 200);
      ys[i](-k * k * 0.3 * r.height);
      c.style.color = k > 0.55 ? "var(--signal)" : "";
    });
  };
  const leave = () => chars.forEach((c, i) => { ys[i](0); c.style.color = ""; });
  title.addEventListener("pointermove", move);
  title.addEventListener("pointerleave", leave);
  return () => { title.removeEventListener("pointermove", move); title.removeEventListener("pointerleave", leave); };
}

/** The button leans toward the pointer and springs back on leave. Returns the cleanup. */
function magnet(b: HTMLElement) {
  const bx = gsap.quickTo(b, "x", { duration: 0.6, ease: "elastic.out(1, 0.4)" });
  const by = gsap.quickTo(b, "y", { duration: 0.6, ease: "elastic.out(1, 0.4)" });
  const move = (e: PointerEvent) => {
    const r = b.getBoundingClientRect();
    // the pull is capped, so a wide button does not travel far
    bx(gsap.utils.clamp(-14, 14, (e.clientX - (r.left + r.width / 2)) * 0.3));
    by(gsap.utils.clamp(-10, 10, (e.clientY - (r.top + r.height / 2)) * 0.4));
  };
  const leave = () => { bx(0); by(0); };
  b.addEventListener("pointermove", move);
  b.addEventListener("pointerleave", leave);
  return () => { b.removeEventListener("pointermove", move); b.removeEventListener("pointerleave", leave); };
}

/**
 * Wire every marked element inside `scope`. Entrances play when the element scrolls into view,
 * or right away with `now` (for things that open, like the project drawer). `deps` re-runs it.
 */
export function useKinetic(scope: React.RefObject<HTMLElement | null>, { now = false, deps = [] as unknown[] } = {}) {
  useGSAP((_ctx, contextSafe) => {
    const root = scope.current;
    if (!root || still()) return;
    const q = (sel: string) => gsap.utils.toArray<HTMLElement>(sel, root);
    const hover = fine();
    const off: (() => void)[] = [];
    const when = (el: HTMLElement, play: () => void) => {
      const safe = contextSafe!(play);
      if (now) gsap.delayedCall(0.25, safe);
      else ScrollTrigger.create({ trigger: el, start: "top 88%", once: true, onEnter: safe });
    };

    q("[data-assemble]").forEach((t) => {
      const split = SplitText.create(t, { type: "words,chars", charsClass: s.ch });
      const chars = split.chars as HTMLElement[];
      gsap.set(chars, { autoAlpha: 0, yPercent: 110, rotate: 8 });
      when(t, () => gsap.to(chars, { autoAlpha: 1, yPercent: 0, rotate: 0, duration: 0.9, ease: "expo.out", stagger: 0.025 }));
      if (hover) off.push(lift(t, chars));
      off.push(() => split.revert());
    });
    // kickers: a plain fade as they scroll in
    q("[data-decode]").forEach((d) => {
      gsap.set(d, { autoAlpha: 0 });
      when(d, () => gsap.to(d, { autoAlpha: 1, duration: 0.6, ease: "power2.out" }));
    });
    if (hover) q("[data-mag]").forEach((b) => off.push(magnet(b)));

    return () => off.forEach((f) => f());
  }, { scope, dependencies: deps, revertOnUpdate: true });
}
