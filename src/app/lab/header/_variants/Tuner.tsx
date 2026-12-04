"use client";

import { useEffect, useRef, useState } from "react";
import s from "./tuner.module.css";
import { ALL, pad3, type HeaderProps } from "@/components/header/data";
import { jump, useActiveSection, useBakuTime, useMenu, useScroll } from "@/components/header/hooks";

/** Mobile tuner scale spans this share of the screen height. */
const TOP = 0.2, SPAN = 0.56;
/** Desktop rail width; the page is pushed right by this much. */
const RAIL = 168;

/**
 * D — Tuner. Desktop: a rail on the left edge marked like a radio dial; each
 * section sits on the scale where it really starts on the page, and an orange
 * needle follows the scroll. Mobile: the menu is the dial itself: drag the
 * needle and release to land on a section (or just tap one).
 */
export default function Tuner({ socials }: HeaderProps) {
  const active = useActiveSection();
  const time = useBakuTime();
  const { open, setOpen, go } = useMenu();
  const cur = Math.max(0, ALL.findIndex((x) => x.id === active));

  const scale = useRef<HTMLDivElement>(null);
  const needle = useRef<HTMLDivElement>(null);
  const readPct = useRef<HTMLSpanElement>(null);
  const topFill = useRef<HTMLElement>(null);

  // desktop: needle follows scroll; marks sit at each section's real offset
  useScroll((p) => {
    const h = scale.current!.clientHeight;
    needle.current!.style.transform = `translateY(${p * h}px)`;
    readPct.current!.textContent = pad3(p * 100);
    topFill.current!.style.transform = `scaleX(${p})`;
  });
  useEffect(() => {
    const root = document.documentElement;
    const desk = matchMedia("(min-width: 900px)");
    const pad = () => root.style.setProperty("--rail", desk.matches ? `${RAIL}px` : "0px");
    pad();
    desk.addEventListener("change", pad);
    const place = () => {
      const max = root.scrollHeight - innerHeight;
      scale.current!.querySelectorAll<HTMLElement>("[data-mark]").forEach((el) => {
        const sec = document.getElementById(el.dataset.mark!);
        el.style.top = `${max > 0 ? Math.min(1, (sec?.offsetTop ?? 0) / max) * 100 : 0}%`;
      });
    };
    const ro = new ResizeObserver(place);
    ro.observe(document.body);
    return () => { ro.disconnect(); desk.removeEventListener("change", pad); root.style.removeProperty("--rail"); };
  }, []);

  // mobile dial
  const [sel, setSel] = useState(0);
  const dial = useRef<HTMLDivElement>(null);
  const drag = useRef({ on: false, y0: 0, moved: false, sel: 0 });

  const yOf = (i: number) => (TOP + (SPAN * i) / (ALL.length - 1)) * 100;
  const putNeedle = (pctY: number, snap: boolean) => {
    const el = dial.current!.querySelector<HTMLElement>("[data-dial-needle]")!;
    el.style.transition = snap ? "top .45s cubic-bezier(.22,1,.36,1)" : "none";
    el.style.top = `${pctY}%`;
  };
  const pick = (clientY: number) => {
    const t = Math.min(1, Math.max(0, (clientY / innerHeight - TOP) / SPAN));
    putNeedle((TOP + t * SPAN) * 100, false);
    const i = Math.round(t * (ALL.length - 1));
    if (i !== drag.current.sel) {
      drag.current.sel = i;
      setSel(i);
      navigator.vibrate?.(6);
    }
  };

  const openDial = () => {
    setSel(cur);
    drag.current.sel = cur;
    putNeedle(yOf(cur), false);
    setOpen((o) => !o);
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("ul")) return; // socials stay plain links
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { ...drag.current, on: true, y0: e.clientY, moved: false };
    pick(e.clientY);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d.on) return;
    if (Math.abs(e.clientY - d.y0) > 4) d.moved = true;
    pick(e.clientY);
  };
  const onUp = () => {
    const d = drag.current;
    if (!d.on) return;
    d.on = false;
    putNeedle(yOf(d.sel), true);
    const id = ALL[d.sel].id;
    setTimeout(() => go(id), 260); // brief lock-on before travelling
  };

  return (
    <>
      {/* ---------- desktop rail ---------- */}
      <aside className={s.rail}>
        <a href="#index" className={s.brand} onClick={jump(go, "index")}>
          <i className={s.sq} /> AA
        </a>
        <div ref={scale} className={s.scale}>
          {ALL.map((it) => (
            <a
              key={it.id}
              href={`#${it.id}`}
              data-mark={it.id}
              className={s.mark}
              aria-current={active === it.id ? "location" : undefined}
              onClick={jump(go, it.id)}
            >
              <span className={s.markIdx}>{it.n}</span> {it.label}
            </a>
          ))}
          <div ref={needle} className={s.needle}>
            <span ref={readPct}>000</span>
          </div>
        </div>
        <div className={s.foot}>
          <span className={s.fg}>{time}</span>
          <span>Baku</span>
        </div>
      </aside>
      <div className={s.corner}>
        <span><i className={s.dot} /> Available</span>
        <a href="#contact" onClick={jump(go, "contact")}>Contact <span className={s.sig}>↗</span></a>
      </div>

      {/* ---------- mobile bar ---------- */}
      <header className={s.bar} data-open={open}>
        <a href="#index" className={s.brand} onClick={jump(go, "index")}>
          <i className={s.sq} /> AA
        </a>
        <span className={s.ch}>
          CH <span className={s.sig}>{ALL[cur].n}</span> <span className={s.fg} key={active}>{ALL[cur].label}</span>
        </span>
        <button type="button" className={s.tune} aria-expanded={open} aria-controls="menu-tuner" onClick={openDial}>
          {open ? "Close" : "Tune"}
          <i className={s.knob} />
        </button>
        <i ref={topFill} className={s.topFill} />
      </header>

      <div
        ref={dial}
        id="menu-tuner"
        className={s.dial}
        data-open={open}
        inert={!open}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <i className={s.dialScale} style={{ top: `${TOP * 100}%`, height: `${SPAN * 100}%` }} />
        {ALL.map((it, i) => (
          <a
            key={it.id}
            href={`#${it.id}`}
            className={s.station}
            data-sel={i === sel}
            style={{ top: `${yOf(i)}%`, "--i": i } as React.CSSProperties}
            onClick={(e) => {
              // pointer taps are handled by the dial (tap = tune to the nearest station); keyboard still activates
              e.preventDefault();
              if (e.detail === 0) go(it.id);
            }}
          >
            <span className={s.stIdx}>{it.n}</span>
            <span className={s.stLabel}>{it.label}</span>
          </a>
        ))}
        <div className={s.dialNeedle} data-dial-needle>
          <span>CH {ALL[sel].n}</span>
        </div>
        <p className={s.hint}>Drag to tune · release to enter</p>
        <ul className={s.socials}>
          {socials.map((x) => (
            <li key={x.label}><a href={x.href} target="_blank" rel="noreferrer">{x.label}</a></li>
          ))}
        </ul>
      </div>
    </>
  );
}
