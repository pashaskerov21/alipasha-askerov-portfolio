"use client";

import { useEffect, useRef } from "react";
import type { WorkItem } from "@/types/work";
import { ERAS, EKSPERTIZA_RATIO, gsap, useGSAP, reduced, unit, Mark, Shot, Status, Links } from "./kit";
import { lockScroll, unlockScroll } from "@/components/site/scroll";
import Workflow from "./Workflow";
import Trace from "./Trace";
import s from "./drawer.module.css";
import { useKinetic } from "@/components/motion/kinetic";

/**
 * A project's file: slides in from the right on desktop, up from the bottom on phones.
 * Escape, the scrim or the close button shut it; focus returns to whatever opened it.
 */
export default function Drawer({ w, onClose }: { w: WorkItem | null; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const open = !!w;
  // the kicker and title play as the file opens, and again for each project (they are keyed by slug)
  useKinetic(root, { now: true, deps: [w?.slug] });

  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement as HTMLElement;
    lockScroll("drawer");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    root.current?.querySelector<HTMLElement>("[data-panel]")?.focus({ preventScroll: true });
    return () => {
      unlockScroll("drawer");
      removeEventListener("keydown", onKey);
      back.current?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  useGSAP(() => {
    if (!w) return;
    const panel = root.current!.querySelector("[data-panel]");
    const phone = matchMedia("(max-width: 760px)").matches;
    if (reduced()) return;
    gsap.fromTo("[data-scrim]", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 });
    gsap.fromTo(panel, phone ? { yPercent: 100, xPercent: 0 } : { xPercent: 100, yPercent: 0 }, { xPercent: 0, yPercent: 0, duration: 0.9, ease: "expo.out" });
    gsap.fromTo("[data-in]", { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: "expo.out", stagger: 0.04, delay: 0.2 });
  }, { scope: root, dependencies: [w?.slug] });

  if (!w) return null;
  const era = ERAS.find((e) => e.id === w.era)!;
  const sh = w.shots;

  return (
    <div ref={root} className={s.root}>
      <div className={s.scrim} data-scrim onClick={onClose} aria-hidden />
      <article className={s.panel} data-panel role="dialog" aria-modal="true" aria-labelledby="file-title" tabIndex={-1}>
        <header className={s.bar}>
          <span><b>U.{unit(w)}</b> · {w.era === "own" ? era.label : `at ${era.label}`} · {era.period}</span>
          <Status s={w.status} />
          <button type="button" className={s.close} onClick={onClose} aria-label="Close file"><i /></button>
        </header>

        <div className={s.body} data-lenis-prevent>
          <p key={`k-${w.slug}`} className={s.kicker}><span data-decode>{w.kind} — {w.role}</span></p>
          <h3 key={`t-${w.slug}`} id="file-title" className={s.title} data-assemble>{w.title}{w.note && <em>{w.note}</em>}</h3>
          {w.client && <p className={s.client} data-in>{w.client}</p>}
          <p className={s.summary} data-in>{w.summary}</p>
          {w.links.length > 0 && (
            <p className={s.top} data-in>
              {w.links.map((l) => (
                <a key={l.href} className={s.go} href={l.href} {...(l.href.startsWith("/") ? {} : { target: "_blank", rel: "noreferrer" })}>
                  {l.label === "Live" ? "Visit site" : l.label}<i aria-hidden>↗</i>
                </a>
              ))}
            </p>
          )}

          <div className={s.media} data-in>
            {sh.screens && (
              <div className={s.screens}>
                {sh.screens.map((x) => (
                  <Shot key={x.src} src={x.src} alt={`${w.title} — ${x.label}`} w={450} h={1000} sizes="(max-width: 760px) 44vw, 150px" on hud={[x.label]} />
                ))}
              </div>
            )}
            {sh.mark && (
              <>
                <div className={s.markBox}>
                  <Mark src={sh.mark} label={w.client ?? w.title} ratio={EKSPERTIZA_RATIO} className={s.mark} />
                </div>
                <Workflow />
              </>
            )}
            {sh.d1 && <Shot className={s.hero} src={sh.d1} alt={`${w.title} — home`} sizes="(max-width: 760px) 92vw, 640px" on />}
            {w.tier === "tool" && <div className={s.trace}><Trace w={w} hot dense always className={s.traceCv} /></div>}
            {!sh.d1 && !sh.screens && !sh.mark && w.tier !== "tool" && (
              <p className={s.none}>No capture — {w.status === "offline" ? "the build is no longer online." : "the staging build no longer renders."}</p>
            )}
          </div>

          {w.highlights && (
            <ol className={s.hl}>
              {w.highlights.map((h, i) => <li key={i} data-in><span>{String(i + 1).padStart(2, "0")}</span>{h}</li>)}
            </ol>
          )}

          <dl className={s.spec}>
            <div data-in><dt>Stack</dt><dd><ul className={s.stack}>{w.stack.map((x) => <li key={x}>{x}</li>)}</ul></dd></div>
            {w.team && (
              <div data-in><dt>Team</dt><dd>{w.team.map((p) => <span key={p.name} className={s.person}>{p.name}<i>{p.role}</i></span>)}</dd></div>
            )}
            {w.links.length > 0 && <div data-in><dt>Links</dt><dd><Links w={w} /></dd></div>}
          </dl>
        </div>
      </article>
    </div>
  );
}
