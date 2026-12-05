"use client";

import { useCallback, useEffect, useState } from "react";
import { lockScroll, unlockScroll } from "./scroll";
import Preloader, { type PreloaderData } from "@/components/preloader/Preloader";
import Hero from "@/components/hero/Hero";
import type { HeroData } from "@/components/hero/intro";

type Phase = "loading" | "reveal" | "done";

/**
 * 00 Boot + 02 Hero: the preloader (a flight through the Pipeline) covers the page; as it exits
 * through the last ring the page shows through and the hero condenses its points into the name.
 * The hero's intro starts on the reveal.
 */
export default function Opening({ hero, boot }: { hero: HeroData; boot: PreloaderData }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const reveal = useCallback(() => setPhase((p) => (p === "loading" ? "reveal" : p)), []);
  const done = useCallback(() => setPhase("done"), []);

  // the page does not scroll while the preloader is on; it opens when the preloader closes
  useEffect(() => {
    lockScroll("boot");
    return () => unlockScroll("boot");
  }, []);
  useEffect(() => {
    if (phase === "done") unlockScroll("boot");
  }, [phase]);

  return (
    <>
      <Hero data={hero} play={phase !== "loading"} />
      {phase !== "done" && <Preloader data={boot} onReveal={reveal} onDone={done} />}
    </>
  );
}
