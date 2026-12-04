"use client";

import { useRef } from "react";
import s from "./viewfinder.module.css";
import { ALL, NAV, pad3, type HeaderProps } from "@/components/header/data";
import { jump, scramble, useActiveSection, useBakuTime, useMenu, useScroll } from "@/components/header/hooks";

/**
 * B — Viewfinder. No bar: the HUD lives in the four corners of the frame,
 * like a camera viewfinder. Mobile: the menu opens as an iris from the
 * button, with a reticle around a centred index.
 */
export default function Viewfinder({ name, socials }: HeaderProps) {
  const active = useActiveSection();
  const time = useBakuTime();
  const { open, setOpen, go } = useMenu();
  const iris = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLElement>(null);
  const pct = useRef<HTMLSpanElement>(null);
  const sec = Math.max(0, ALL.findIndex((x) => x.id === active));

  useScroll((p) => {
    fill.current!.style.transform = `scaleX(${p})`;
    pct.current!.textContent = pad3(p * 100);
  });

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    iris.current!.style.setProperty("--x", `${r.left + r.width / 2}px`);
    iris.current!.style.setProperty("--y", `${r.top + r.height / 2}px`);
    setOpen((o) => !o);
  };

  return (
    <>
      <div className={s.frame} data-open={open}>
        <i className={`${s.c} ${s.c1}`} /><i className={`${s.c} ${s.c2}`} />
        <i className={`${s.c} ${s.c3}`} /><i className={`${s.c} ${s.c4}`} />

        <a href="#index" className={s.tl} onClick={jump(go, "index")}>
          <b>{name}</b>
          <span>Software Engineer — Baku</span>
        </a>

        <nav className={s.tr} aria-label="Primary">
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
        <button type="button" className={s.menuBtn} aria-expanded={open} aria-controls="menu-viewfinder" onClick={toggle}>
          <span className={s.br}>[</span>{open ? "Close" : "Menu"}<span className={s.br}>]</span>
        </button>

        <div className={s.bl}>
          <span className={s.coords}>40.4093°N 49.8671°E · </span>
          <span className={s.fg}>{time}</span>
        </div>
        <div className={s.brc}>
          <span>SEC <span className={s.fg}>{String(sec).padStart(2, "0")}</span> / {String(ALL.length - 1).padStart(2, "0")}</span>
          <span className={s.track}><i ref={fill} /></span>
          <span className={s.fg}><span ref={pct}>000</span>%</span>
        </div>
      </div>

      <div ref={iris} id="menu-viewfinder" className={s.iris} data-open={open} inert={!open}>
        <i className={s.hline} /><i className={s.vline} />
        <i className={s.ring} />
        <ol className={s.list}>
          {ALL.map((it, i) => (
            <li key={it.id} style={{ "--i": i } as React.CSSProperties}>
              <a href={`#${it.id}`} aria-current={active === it.id ? "location" : undefined} onClick={jump(go, it.id)}>
                <sup>{it.n}</sup>{it.label}
              </a>
            </li>
          ))}
        </ol>
        <ul className={s.socials}>
          {socials.map((x) => (
            <li key={x.label}><a href={x.href} target="_blank" rel="noreferrer">{x.short}</a></li>
          ))}
        </ul>
      </div>
    </>
  );
}
