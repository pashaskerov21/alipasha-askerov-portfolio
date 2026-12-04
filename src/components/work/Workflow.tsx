"use client";

import { useRef, useState } from "react";
import { gsap, ScrollTrigger, useGSAP, reduced } from "./kit";
import s from "./workflow.module.css";

/** Ekspertiza's review chain — the visual for a system that cannot be screenshotted. */
const STAGES = [
  { who: "Applicant", what: "Submits the application with SİMA e-signature" },
  { who: "Finance", what: "Verifies payment and documents" },
  { who: "Coordinator", what: "Assigns the application to an expert" },
  { who: "Expert", what: "Conducts the examination" },
  { who: "Chief expert", what: "Approves the final opinion" },
  { who: "Response", what: "Issued to the applicant" },
];
const LAST = STAGES.length - 1;

/**
 * An application token travels the chain on a loop, lighting each desk as it passes.
 * Laid out as a vertical list: one row per stage, the rail running through the nodes.
 */
export default function Workflow({ className }: { className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [app, setApp] = useState(412);

  useGSAP(() => {
    const el = root.current!;
    const nodes = [...el.querySelectorAll<HTMLElement>("[data-stage]")];
    const light = (i: number) => nodes.forEach((n, k) => n.toggleAttribute("data-lit", k <= i + 0.02));
    if (reduced()) { el.style.setProperty("--i", String(LAST)); light(LAST); setStep(LAST); return; }

    const proxy = { i: 0 };
    const sync = () => { el.style.setProperty("--i", proxy.i.toFixed(4)); light(proxy.i); };
    const tl = gsap.timeline({ repeat: -1, paused: true, onRepeat: () => setApp((a) => a + 1) });
    tl.call(() => setStep(0)).to({}, { duration: 0.9 });
    for (let k = 1; k <= LAST; k++) {
      tl.to(proxy, { i: k, duration: 0.75, ease: "power3.inOut", onUpdate: sync })
        .call(() => setStep(k))
        .to({}, { duration: k === LAST ? 1.8 : 0.85 });
    }
    tl.to(el, { autoAlpha: 0.35, duration: 0.3 }).set(proxy, { i: 0, onComplete: sync }).call(sync).to(el, { autoAlpha: 1, duration: 0.3 });
    sync();
    ScrollTrigger.create({ trigger: el, start: "top bottom", end: "bottom top", onToggle: (t) => (t.isActive ? tl.play() : tl.pause()) });
  }, { scope: root });

  const st = STAGES[step];
  return (
    <div ref={root} className={`${s.flow} ${className ?? ""}`} style={{ "--n": STAGES.length } as React.CSSProperties}>
      <header className={s.head}>
        <span>Review workflow</span>
        <span className={s.ticker} aria-live="off">
          APP-2026-{String(app).padStart(4, "0")} <b>{String(step + 1).padStart(2, "0")} · {st.who}</b>
        </span>
      </header>
      <div className={s.track}>
        <i className={s.rail} aria-hidden />
        <i className={s.fill} aria-hidden />
        <i className={s.packet} aria-hidden />
        <ol className={s.stages}>
          {STAGES.map((x, k) => (
            <li key={x.who} data-stage>
              <i className={s.node} aria-hidden />
              <span className={s.n}>{String(k + 1).padStart(2, "0")}</span>
              <b>{x.who}</b>
              <span className={s.desc}>{x.what}</span>
            </li>
          ))}
        </ol>
      </div>
      <footer className={s.foot}>
        <span>2 portals</span><span>5 review stages</span><span>Role-based access</span>
      </footer>
    </div>
  );
}
