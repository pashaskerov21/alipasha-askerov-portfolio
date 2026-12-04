"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import s from "./cursor.module.css";

/** Anything the pointer can act on lights the cursor's frame. */
const HOT = 'a, button, [role="button"], summary, [data-hot]';

/**
 * Crosshair cursor, from the Control Room concept: two hairlines that follow the pointer with a
 * little lag, a signal-orange frame that closes round anything clickable, and an X / Y read-out.
 * Mouse and trackpad only; touch screens and keyboard-only users keep the system cursor.
 */
export default function Cursor() {
  const root = useRef<HTMLDivElement>(null);
  const out = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!matchMedia("(pointer: fine)").matches) return;
    const el = root.current!, rd = out.current!;
    const html = document.documentElement;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mouse = { x: innerWidth / 2, y: innerHeight / 2 };
    const pos = { ...mouse };
    let seen = false;
    let text = "";

    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      mouse.x = e.clientX; mouse.y = e.clientY;
      if (!seen) { seen = true; pos.x = mouse.x; pos.y = mouse.y; html.classList.add("has-cursor"); el.dataset.on = "true"; }
    };
    const over = (e: PointerEvent) => {
      el.dataset.hot = String(!!(e.target as Element | null)?.closest?.(HOT));
    };
    const leave = () => { el.dataset.on = "false"; };
    const enter = () => { if (seen) el.dataset.on = "true"; };
    const press = (v: boolean) => () => { el.dataset.down = String(v); };
    const down = press(true), up = press(false);

    const tick = () => {
      const k = calm ? 1 : 0.35;
      pos.x += (mouse.x - pos.x) * k;
      pos.y += (mouse.y - pos.y) * k;
      el.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
      const t = `X ${String(Math.round(mouse.x)).padStart(4, "0")} · Y ${String(Math.round(mouse.y + scrollY)).padStart(4, "0")}`;
      if (t !== text) { text = t; rd.textContent = t; }
    };
    gsap.ticker.add(tick);

    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerover", over, { passive: true });
    addEventListener("pointerdown", down);
    addEventListener("pointerup", up);
    document.documentElement.addEventListener("pointerleave", leave);
    document.documentElement.addEventListener("pointerenter", enter);

    return () => {
      gsap.ticker.remove(tick);
      removeEventListener("pointermove", move);
      removeEventListener("pointerover", over);
      removeEventListener("pointerdown", down);
      removeEventListener("pointerup", up);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.documentElement.removeEventListener("pointerenter", enter);
      html.classList.remove("has-cursor");
    };
  }, []);

  return (
    <div ref={root} className={s.cur} aria-hidden>
      <i className={s.h} />
      <i className={s.v} />
      <span className={s.box} />
      <span ref={out} className={s.rd}>X 0000 · Y 0000</span>
    </div>
  );
}
