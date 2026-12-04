"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { setLenis } from "./scroll";

gsap.registerPlugin(ScrollTrigger);

/**
 * Smooth, slow scrolling with Lenis, driven by GSAP's ticker so ScrollTrigger stays in step.
 * Skipped under prefers-reduced-motion (native scrolling). Locks are handled in ./scroll.
 */
export default function SmoothScroll() {
  useEffect(() => {
    history.scrollRestoration = "manual";
    scrollTo(0, 0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // slow and heavy: a wheel click travels ~35px and the page glides to a stop over ~2s
    const lenis = new Lenis({ lerp: 0.04, wheelMultiplier: 0.35, smoothWheel: true });
    const onTick = (t: number) => lenis.raf(t * 1000);
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);
    setLenis(lenis);

    return () => {
      gsap.ticker.remove(onTick);
      setLenis(null);
      lenis.destroy();
    };
  }, []);

  return null;
}
