"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Flip } from "gsap/Flip";
import type { WorkItem, WorkTier } from "@/types/work";
import { TIERS, WORK, EKSPERTIZA_RATIO, HOT, count, gsap, ScrollTrigger, useGSAP, reduced, rise, unit, useReveal, Mark, Rise, Shot, Status } from "./kit";
import Drawer from "./Drawer";
import ToolIcon from "./ToolIcon";
import s from "./work.module.css";
import { useKinetic } from "@/components/motion/kinetic";

gsap.registerPlugin(Flip);

const GROUPS: { tier: WorkTier; label: string; note: string }[] = [
  { tier: "selected", label: "Selected", note: "Click any file to open it" },
  { tier: "contribution", label: "Contributed", note: "Joined mid-project · new pages, responsive and UI fixes" },
  { tier: "archive", label: "Archive", note: "Proton, 2022 — 24 · mostly staging builds" },
  { tier: "tool", label: "Own tools", note: "Built for myself, used every day" },
];

/**
 * 03 Work — "Contact Sheet". One hero per project, monochrome with crop marks and a HUD, turning to
 * its own colour under the cursor. Filters re-flow the sheet (GSAP Flip). Every project opens
 * its file (the drawer), which carries the links to the live site.
 */
export default function Work() {
  const root = useRef<HTMLElement>(null);
  const flip = useRef<Flip.FlipState | null>(null);
  const [tier, setTier] = useState<WorkTier | "all">("all");
  const [file, setFile] = useState<WorkItem | null>(null);
  const close = useCallback(() => setFile(null), [setFile]);

  // other sections (the hero's sphere) open a file by slug
  useEffect(() => {
    const open = (e: Event) => {
      const w = WORK.find((x) => x.slug === (e as CustomEvent<string>).detail);
      if (w) setFile(w);
    };
    addEventListener("work:open", open);
    return () => removeEventListener("work:open", open);
  }, []);

  useReveal(root);
  useKinetic(root);

  // touch screens have no hover: the frame crossing the middle of the screen shows its colour
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(hover: none)", () => {
      gsap.utils.toArray<HTMLElement>("[data-flip][data-slug]").forEach((f) =>
        ScrollTrigger.create({ trigger: f, start: "top 62%", end: "bottom 38%", onToggle: (t) => f.toggleAttribute("data-live", t.isActive) }));
    });
    return () => mm.revert();
  }, { scope: root });

  const pick = (t: WorkTier | "all") => {
    if (t === tier) return;
    flip.current = Flip.getState(root.current!.querySelectorAll("[data-flip]"));
    setTier(t);
  };
  useGSAP(() => {
    const st = flip.current;
    if (!st) return;
    flip.current = null;
    if (reduced()) return;
    Flip.from(st, {
      duration: 0.8,
      ease: "expo.inOut",
      absolute: true,
      nested: true,
      onEnter: (els) => gsap.fromTo(els, { autoAlpha: 0, scale: 0.94 }, { autoAlpha: 1, scale: 1, duration: 0.6, delay: 0.3, ease: "expo.out" }),
      onLeave: (els) => gsap.to(els, { autoAlpha: 0, scale: 0.94, duration: 0.35 }),
    });
  }, { dependencies: [tier], scope: root });

  const shown = (t: WorkTier) => tier === "all" || tier === t;

  return (
    <section id="work" ref={root} className={s.sec}>
      <header className={s.head}>
        <p className={s.kicker}><span className={s.sig}>■</span> <span data-decode>01 — Work</span></p>
        <h2 className={s.title} data-assemble>
          Shipped work.<br /><span className={s.dim}>2022 — now.</span>
        </h2>
        <div className={s.side} data-reveal>
          <p className={s.legend}>
            <Status s="live" short /> <Status s="staging" short /> <Status s="internal" short />
          </p>
          <nav className={s.tabs} aria-label="Filter work">
            {TIERS.map((t) => (
              <button key={t.id} type="button" aria-pressed={tier === t.id} onClick={() => pick(t.id)}>
                {t.label}<sup>{count(t.id)}</sup>
              </button>
            ))}
          </nav>
        </div>
      </header>

      <div className={s.sheet}>
        {GROUPS.map((g) => {
          const items = WORK.filter((w) => w.tier === g.tier);
          return [
            <p key={`g-${g.tier}`} className={s.group} data-flip hidden={!shown(g.tier)} data-reveal>
              <b>{g.label}</b><span>{g.note}</span><span>{items.length}</span>
            </p>,
            ...items.map((w) => <Frame key={w.slug} w={w} hidden={!shown(w.tier)} onOpen={() => setFile(w)} />),
          ];
        })}
      </div>

      <Drawer w={file} onClose={close} />
    </section>
  );
}

function Frame({ w, hidden, onOpen }: { w: WorkItem; hidden: boolean; onOpen: () => void }) {
  const title = useRef<HTMLSpanElement>(null);
  const sh = w.shots;
  const sel = w.tier === "selected";
  const sizes = sel ? "(max-width: 760px) 92vw, 58vw" : w.tier === "archive" ? "(max-width: 760px) 46vw, 16vw" : "(max-width: 760px) 92vw, 25vw";

  let visual: React.ReactNode;
  if (w.tier === "tool") {
    visual = null; // own tools are a spec card instead (below)
  } else if (sh.screens) {
    // the app's assistant between two of its screens
    const [l, r] = [sh.screens[0], sh.screens[1]];
    visual = (
      <div className={s.adu}>
        <span className={s.rHud}><span>App Store · Google Play</span><span>iOS & Android</span></span>
        <Shot className={`${s.aduPhone} ${s.aduL}`} src={l.src} alt={`${w.title} — ${l.label}`} w={450} h={1000} sizes="(max-width: 760px) 26vw, 11vw" hud={[l.label]} />
        <span className={s.robot}><Image src="/projects/v2/adu-robot.webp" alt="ADU AI Advisor — the assistant" fill sizes="(max-width: 760px) 50vw, 22vw" /></span>
        <Shot className={`${s.aduPhone} ${s.aduR}`} src={r.src} alt={`${w.title} — ${r.label}`} w={450} h={1000} sizes="(max-width: 760px) 26vw, 11vw" hud={[r.label]} />
      </div>
    );
  } else if (sh.mark) {
    visual = (
      <div className={s.restricted}>
        <span className={s.rHud}><span>Access restricted</span><span>Internal system</span></span>
        <Mark src={sh.mark} label={w.client ?? w.title} ratio={EKSPERTIZA_RATIO} className={s.mark} />
        <span className={s.chain} aria-hidden>{Array.from({ length: 6 }, (_, i) => <i key={i} style={{ "--k": i } as React.CSSProperties} />)}</span>
        <span className={s.rFoot}><span>Citizen → Finance → Coordinator → Expert → Chief expert → Reply</span></span>
      </div>
    );
  } else if (sh.d1) {
    visual = (
      <div className={s.stack}>
        <Shot src={sh.d1} alt={`${w.title} — home page`} sizes={sizes} hud={[`U.${unit(w)}`, "1440 × 900"]} />
      </div>
    );
  } else {
    visual = (
      <div className={s.blank}>
        <span>{w.title}</span>
        <i>{w.status === "offline" ? "Offline" : "No capture"}</i>
      </div>
    );
  }

  // own tools carry no captures: a spec card (header strip, icon and name, a key / value list)
  const body = w.tier === "tool" ? (
    <span className={s.spec}>
      <span className={s.specHd}><span>CH {unit(w)}</span><Status s={w.status} short /></span>
      <span className={s.specMid}>
        <ToolIcon slug={w.slug} className={s.specIc} ring={s.specRing} />
        <span className={s.specTx}>
          <Rise ref={title} className={s.t} text={w.title} />
          <span className={s.specSum}>{w.summary}</span>
        </span>
      </span>
      <span className={s.specDl}>
        <span>Kind</span><b>{w.kind}</b>
        <span>Stack</span><b>{w.stack.join(" · ")}</b>
        <span>Role</span><b>{w.role}</b>
      </span>
    </span>
  ) : (
    <>
      {visual}
      <span className={s.cap}>
        <span className={s.u}>{unit(w)}</span>
        <Rise ref={title} className={s.t} text={w.title} />
        <Status s={w.status} short />
        <span className={s.k}>{w.kind} · {w.role}</span>
      </span>
    </>
  );
  const common = {
    className: `${s.frame} ${HOT}`,
    "data-tier": w.tier,
    "data-slug": w.slug,
    "data-flip": "",
    "data-reveal": "",
    hidden,
    onPointerEnter: () => rise(title.current),
  };

  // every project opens its file; the file carries the links to the live site
  return <button type="button" {...common} onClick={onOpen} aria-label={`Open ${w.title}`}>{body}</button>;
}
