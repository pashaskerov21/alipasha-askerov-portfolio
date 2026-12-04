"use client";

import { useCallback, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import s from "./boot.module.css";
import Preloader, { type PreloaderData } from "@/components/preloader/Preloader";

type Phase = "loading" | "reveal" | "done";

/** Lab page: plays the preloader over a stand-in hero, with a replay control. */
export default function BootLab({ data, name }: { data: PreloaderData; name: string }) {
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<Phase>("loading");
  const hero = useRef<HTMLDivElement>(null);

  const replay = () => { setRun((r) => r + 1); setPhase("loading"); };
  const reveal = useCallback(() => setPhase((p) => (p === "loading" ? "reveal" : p)), []);
  const done = useCallback(() => setPhase("done"), []);
  const revealed = phase !== "loading";

  // the stand-in hero animates in the moment the preloader hands over
  useGSAP(
    () => {
      if (!revealed) {
        gsap.set("[data-char]", { yPercent: 110 });
        gsap.set("[data-in]", { opacity: 0, y: 14 });
        return;
      }
      gsap.to("[data-char]", { yPercent: 0, duration: 1.2, ease: "expo.out", stagger: 0.03 });
      gsap.to("[data-in]", { opacity: 1, y: 0, duration: 1, ease: "power3.out", stagger: 0.06, delay: 0.3 });
    },
    { scope: hero, dependencies: [revealed, run] },
  );

  const [first, last] = name.toUpperCase().split(" ");

  return (
    <>
      <section ref={hero} className={s.hero}>
        <header className={`${s.heroBar} ${s.mono}`} data-in>
          <div>AA / SYS.v2</div>
          <div className={s.dim}>40.4093°N — 49.8671°E</div>
          <div className={s.dim}>Baku · GMT+4</div>
          <div><span className={s.signal}>●</span> Available for work</div>
        </header>
        <div className={s.heroIn}>
          <h1 className={s.heroName}>
            {[first, last].map((w) => (
              <span key={w}>
                {w.split("").map((ch, i) => (
                  <span key={i} data-char>{ch}</span>
                ))}
              </span>
            ))}
          </h1>
          <div className={`${s.heroSpec} ${s.mono} ${s.dim}`}>
            <div data-in>Role<b>Software Engineer</b></div>
            <div data-in>Unit<b>Center of Artificial Intelligence, AUL</b></div>
            <div data-in>Core stack<b>Next.js · React Native · Laravel · Node.js</b></div>
            <div data-in>Origin<b>Process Automation Engineering</b></div>
          </div>
        </div>
      </section>

      {phase !== "done" && <Preloader key={run} data={data} onReveal={reveal} onDone={done} />}

      <nav className={`${s.lab} ${s.mono}`} aria-label="Lab controls">
        <button className={s.replay} onClick={replay}>Replay ↻</button>
      </nav>
    </>
  );
}
