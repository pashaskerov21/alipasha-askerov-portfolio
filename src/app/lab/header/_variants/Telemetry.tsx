"use client";

import { useRef } from "react";
import s from "./telemetry.module.css";
import { NAV, pad3, type HeaderProps } from "@/components/header/data";
import { jump, scramble, useActiveSection, useBakuTime, useMenu, useScroll } from "@/components/header/hooks";

/**
 * A — Telemetry. A control-room bar split into instrument cells; the scroll
 * position runs along its bottom edge. Mobile: the sheet drops from the bar,
 * rows draw in line by line, with a live readout underneath.
 */
export default function Telemetry({ socials }: HeaderProps) {
  const active = useActiveSection();
  const time = useBakuTime();
  const { open, setOpen, go } = useMenu();
  const bar = useRef<HTMLSpanElement>(null);
  const pct = useRef<HTMLSpanElement>(null);

  useScroll((p) => {
    bar.current!.style.transform = `scaleX(${p})`;
    pct.current!.textContent = pad3(p * 100);
  });

  return (
    <>
      <header className={s.bar} data-open={open}>
        <a href="#index" className={`${s.cell} ${s.brand}`} onClick={jump(go, "index")}>
          <i className={s.sq} /> <b>AA</b> <span className={s.dim}>/ SYS.v2</span>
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
        <div className={`${s.cell} ${s.clock}`}>
          <span className={s.dim}>Baku</span> <span className={s.fg}>{time}</span> <span className={`${s.dim} ${s.tz}`}>GMT+4</span>
        </div>
        <div className={`${s.cell} ${s.status}`}>
          <i className={s.dot} /> Available
        </div>
        <button
          type="button"
          className={`${s.cell} ${s.toggle}`}
          aria-expanded={open}
          aria-controls="menu-telemetry"
          onClick={() => setOpen((o) => !o)}
        >
          <span>{open ? "Close" : "Menu"}</span>
          <i className={s.burger} />
        </button>
        <span ref={bar} className={s.progress} />
      </header>

      <div id="menu-telemetry" className={s.sheet} data-open={open} inert={!open}>
        <ol className={s.rows}>
          {NAV.map((it, i) => (
            <li key={it.id} style={{ "--i": i } as React.CSSProperties}>
              <a
                href={`#${it.id}`}
                className={s.row}
                aria-current={active === it.id ? "location" : undefined}
                onClick={jump(go, it.id)}
              >
                <span className={s.rowIdx}>{it.n}</span>
                <span className={s.rowLabel}><span>{it.label}</span></span>
                <span className={s.rowArrow}>→</span>
              </a>
            </li>
          ))}
        </ol>
        <dl className={s.readout}>
          <div><dt>Local</dt><dd>{time} GMT+4</dd></div>
          <div><dt>Position</dt><dd>40.4093°N 49.8671°E</dd></div>
          <div><dt>Status</dt><dd><i className={s.dot} /> Available</dd></div>
          <div><dt>Scroll</dt><dd><span ref={pct}>000</span>%</dd></div>
        </dl>
        <ul className={s.socials}>
          {socials.map((x) => (
            <li key={x.label}><a href={x.href} target="_blank" rel="noreferrer">{x.label} ↗</a></li>
          ))}
        </ul>
      </div>
    </>
  );
}
