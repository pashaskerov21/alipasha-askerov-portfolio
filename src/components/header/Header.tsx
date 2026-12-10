"use client";

import { useRef } from "react";
import Link from "next/link";
import s from "./header.module.css";
import { useKinetic } from "@/components/motion/kinetic";
import { ALL, NAV, pad3, type HeaderProps } from "./data";
import { jump, scramble, useActiveSection, useBakuTime, useMenu, useScroll } from "./hooks";

/**
 * Site header. Desktop: a control-room bar split into instrument cells; scroll
 * progress runs along its bottom edge and labels decode on hover. Mobile: the
 * same bar, compact; the menu unfolds below it as the site's pipeline —
 * passed, current and upcoming sections — with Email / CV / GitHub and the
 * playground (the firing range) on its own row.
 */
export default function Header({ cv, socials }: HeaderProps) {
  const active = useActiveSection();
  const time = useBakuTime();
  const { open, setOpen, go } = useMenu();
  const bar = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLElement>(null);
  const pct = useRef<HTMLSpanElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useKinetic(actions);
  const cur = Math.max(0, ALL.findIndex((x) => x.id === active));

  useScroll((p) => {
    bar.current!.style.transform = `scaleX(${p})`;
    fill.current!.style.transform = `scaleX(${p})`;
    pct.current!.textContent = pad3(p * 100);
  });

  const github = socials.find((x) => x.short === "GH");
  const mail = socials.find((x) => x.short === "@");

  return (
    <>
      <header className={s.bar} data-open={open}>
        <a href="#index" className={`${s.cell} ${s.brand}`} onClick={jump(go, "index")} aria-label="Alipasha Askerov — back to top">
          <svg className={s.logo} viewBox="0 0 64 64" aria-hidden>
            <path d="M4 37C11 37 11 17 20 17S27 48 35 48S41 22 47 22S53 35 60 35" fill="none" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
        <nav className={`${s.cell} ${s.nav}`} aria-label="Primary">
          {NAV.map((it) => (
            <a
              key={it.id}
              href={`#${it.id}`}
              className={s.link}
              aria-current={active === it.id ? "location" : undefined}
              onClick={jump(go, it.id)}
              onMouseEnter={(e) => scramble(e.currentTarget.lastElementChild as HTMLElement)}
            >
              <span className={s.idx}>{it.n}</span>
              <span>{it.label}</span>
            </a>
          ))}
        </nav>
        <Link href="/playground" className={`${s.cell} ${s.play}`} onMouseEnter={(e) => scramble(e.currentTarget.lastElementChild as HTMLElement)}>
          <span>Play Game</span>
        </Link>
        <a href={cv} target="_blank" rel="noreferrer" className={`${s.cell} ${s.play} ${s.cvLink}`} onMouseEnter={(e) => scramble(e.currentTarget.lastElementChild as HTMLElement)}>
          <span>CV</span>
        </a>
        <div className={`${s.cell} ${s.clock}`}>
          <span className={s.dim}>Baku</span> <span className={s.fg}>{time}</span> <span className={`${s.dim} ${s.tz}`}>GMT+4</span>
        </div>
        <button
          type="button"
          className={`${s.cell} ${s.toggle}`}
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen((o) => !o)}
        >
          <span>{open ? "Close" : "Menu"}</span>
          <i className={s.burger} />
        </button>
        <span ref={bar} className={s.progress} />
      </header>

      {/* mobile menu: a card in thumb reach at the bottom, unfolding upward into the site as a pipeline */}
      <button type="button" className={s.scrim} data-open={open} aria-hidden tabIndex={-1} onClick={() => setOpen(false)} />
      <div id="site-menu" className={s.sheet} data-open={open} inert={!open}>
        <div className={s.panel}>
          <div className={s.panelIn} data-lenis-prevent>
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
            <div ref={actions} className={s.actions}>
              {mail && <a href={mail.href}>Email</a>}
              <a href={cv} target="_blank" rel="noreferrer" data-mag>CV ↓</a>
              {github && <a href={github.href} target="_blank" rel="noreferrer">GitHub ↗</a>}
              <Link href="/playground" className={s.playRow}>Play Game</Link>
            </div>
          </div>
        </div>
        <div className={s.dockRow}>
          <span className={s.nowIdx}>{ALL[cur].n}</span>
          <span className={s.nowLabel}>{ALL[cur].label}</span>
          <span className={s.pct}><span ref={pct}>000</span>%</span>
          <button type="button" className={s.close} aria-label="Close menu" onClick={() => setOpen(false)}>
            <i />
          </button>
          <i ref={fill} className={s.fill} />
        </div>
      </div>
    </>
  );
}
