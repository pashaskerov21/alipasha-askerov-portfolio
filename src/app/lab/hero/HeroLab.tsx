"use client";

import { useCallback, useState } from "react";
import s from "./herolab.module.css";
import Preloader, { type PreloaderData } from "@/components/preloader/Preloader";
import type { HeroData, HeroProps } from "@/components/hero/intro";
import type { VariantKey } from "./_variants/meta";
import Latent from "./_variants/Latent";
import Signal from "./_variants/Signal";
import TwoSystems from "./_variants/TwoSystems";
import Archive from "./_variants/Archive";
import LatentArchive from "@/components/hero/Hero";

const HEROES: Record<VariantKey, React.ComponentType<HeroProps>> = { e: LatentArchive, a: Latent, b: Signal, c: TwoSystems, d: Archive };

type Phase = "loading" | "reveal" | "done";

/** Plays a hero variant, alone or behind the preloader, with replay controls. */
export default function HeroLab({ v, data, boot }: { v: VariantKey; data: HeroData; boot: PreloaderData }) {
  const Hero = HEROES[v];
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<Phase>("done");

  const replay = (withBoot: boolean) => { setRun((r) => r + 1); setPhase(withBoot ? "loading" : "done"); scrollTo(0, 0); };
  const reveal = useCallback(() => setPhase((p) => (p === "loading" ? "reveal" : p)), []);
  const done = useCallback(() => setPhase("done"), []);

  return (
    <>
      <Hero key={run} data={data} play={phase !== "loading"} />
      {phase !== "done" && <Preloader key={`boot-${run}`} data={boot} onReveal={reveal} onDone={done} />}
      <nav className={s.lab} aria-label="Lab controls">
        <button type="button" onClick={() => replay(false)}>Replay ↻</button>
        <button type="button" onClick={() => replay(true)}>With preloader ▶</button>
      </nav>
    </>
  );
}
