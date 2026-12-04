"use client";

import { useRef, useState } from "react";
import s from "./dock.module.css";
import { ALL, NAV, pad3, type HeaderProps } from "@/components/header/data";
import { jump, scramble, useActiveSection, useMenu, useScroll } from "@/components/header/hooks";

/**
 * C — Dock. A compact instrument that condenses once you leave the hero:
 * the links fold away into a "now playing" readout of the current section.
 * Mobile: the dock sits at the bottom, in thumb reach, and unfolds upward
 * into the site as a pipeline — passed, current and upcoming stages.
 */
export default function Dock({ cv, socials }: HeaderProps) {
  const active = useActiveSection();
  const { open, setOpen, go } = useMenu();
  const [compact, setCompact] = useState(false);
  const fills = useRef<HTMLDivElement>(null);
  const pct = useRef<HTMLSpanElement>(null);
  const cur = Math.max(0, ALL.findIndex((x) => x.id === active));
  const now = ALL[cur];

  useScroll((p, y) => {
    setCompact(y > innerHeight * 0.6);
    fills.current!.querySelectorAll<HTMLElement>("[data-fill]").forEach((el) => (el.style.transform = `scaleX(${p})`));
    pct.current!.textContent = pad3(p * 100);
  });

  const github = socials.find((x) => x.short === "GH");
  const mail = socials.find((x) => x.short === "@");

  return (
    <div ref={fills}>
      <button type="button" className={s.scrim} data-open={open} aria-hidden tabIndex={-1} onClick={() => setOpen(false)} />

      <header className={s.dock} data-compact={compact} data-open={open}>
        {/* mobile sheet: the site as a pipeline */}
        <div id="menu-dock" className={s.panel} inert={!open}>
          <div className={s.panelIn}>
            <ol className={s.stages}>
              {ALL.map((it, i) => {
                const state = i < cur ? "done" : i === cur ? "now" : "next";
                return (
                  <li key={it.id} data-state={state} style={{ "--i": ALL.length - i } as React.CSSProperties}>
                    <a href={`#${it.id}`} onClick={jump(go, it.id)} aria-current={state === "now" ? "location" : undefined}>
                      <i className={s.node} />
                      <span className={s.stageLabel}>{it.label}</span>
                      <span className={s.stageMeta}>{state === "done" ? "passed" : state === "now" ? "now" : it.n}</span>
                    </a>
                  </li>
                );
              })}
            </ol>
            <div className={s.actions}>
              {mail && <a href={mail.href}>Email</a>}
              <a href={cv} target="_blank" rel="noreferrer">CV ↓</a>
              {github && <a href={github.href} target="_blank" rel="noreferrer">GitHub ↗</a>}
            </div>
          </div>
        </div>

        <div className={s.row}>
          <a href="#index" className={s.brand} onClick={jump(go, "index")}>
            <i className={s.sq} /> AA
          </a>
          <nav className={s.links} aria-label="Primary">
            {NAV.map((it) => (
              <a
                key={it.id}
                href={`#${it.id}`}
                aria-current={active === it.id ? "location" : undefined}
                onClick={jump(go, it.id)}
                onMouseEnter={(e) => scramble(e.currentTarget)}
              >
                {it.label}
              </a>
            ))}
          </nav>
          <div className={s.now} aria-live="polite">
            <span className={s.nowIdx}>{now.n}</span>
            <span className={s.nowLabel} key={now.id}>{now.label}</span>
            <span className={s.track}><i data-fill /></span>
            <span className={s.pct}><span ref={pct}>000</span>%</span>
          </div>
          <a href="#contact" className={s.cta} onClick={jump(go, "contact")}>Let’s talk <span>→</span></a>
          <button
            type="button"
            className={s.plus}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="menu-dock"
            onClick={() => setOpen((o) => !o)}
          >
            <i />
          </button>
          <i className={s.mobileFill} data-fill />
        </div>
      </header>
    </div>
  );
}
