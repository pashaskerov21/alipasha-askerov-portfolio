import { ALL } from "./data";
import { lockScroll, unlockScroll, scrollToElement } from "@/components/site/scroll";
import { useCallback, useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";

export function scrollToId(id: string) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = document.getElementById(id);
  if (reduce) el?.scrollIntoView({ behavior: "auto" });
  else scrollToElement(el);
}

/** The section crossing the middle of the viewport. */
export function useActiveSection() {
  const [active, setActive] = useState("index");
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-45% 0px -54% 0px" },
    );
    for (const { id } of ALL) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return active;
}

/** Calls `cb(progress 0–1, scrollY)` on scroll, once per frame. Write to the DOM in it, not to state. */
export function useScroll(cb: (p: number, y: number) => void) {
  const onScroll = useEffectEvent(cb);
  useEffect(() => {
    let raf = 0;
    const run = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - innerHeight;
      onScroll(max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0, scrollY);
    };
    const req = () => { if (!raf) raf = requestAnimationFrame(run); };
    req();
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", req);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", req); removeEventListener("resize", req); };
  }, []);
}

const subscribeClock = (cb: () => void) => { const t = setInterval(cb, 1000); return () => clearInterval(t); };
const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baku", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/** Local time in Baku, "--:--:--" until hydrated. */
export function useBakuTime(withSeconds = true) {
  const sec = useSyncExternalStore(subscribeClock, () => Math.floor(Date.now() / 1000), () => 0);
  if (!sec) return withSeconds ? "--:--:--" : "--:--";
  const t = fmt.format(sec * 1000);
  return withSeconds ? t : t.slice(0, 5);
}

/** Mobile menu state: locks page scroll while open, closes on Escape or when the viewport grows to desktop. */
export function useMenu(desktopFrom = 900) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    lockScroll("menu");
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onResize = () => { if (innerWidth >= desktopFrom) setOpen(false); };
    addEventListener("keydown", onKey);
    addEventListener("resize", onResize);
    return () => { unlockScroll("menu"); removeEventListener("keydown", onKey); removeEventListener("resize", onResize); };
  }, [open, desktopFrom]);

  /** Close the menu and travel to a section. */
  const go = useCallback((id: string) => {
    unlockScroll("menu");
    setOpen(false);
    scrollToId(id);
  }, []);
  return { open, setOpen, go };
}

/** onClick for in-page anchors. */
export const jump = (go: (id: string) => void, id: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  go(id);
};

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_";

/** Hover effect: the label resolves out of random glyphs, left to right. Use on mono text. */
export function scramble(el: HTMLElement) {
  const text = (el.dataset.text ??= el.textContent ?? "");
  cancelAnimationFrame(Number(el.dataset.raf) || 0);
  let f = 0;
  const tick = () => {
    f++;
    const done = Math.max(0, (f - 4) / 1.6);
    el.textContent = [...text].map((c, i) => (c === " " || i < done ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join("");
    if (done < text.length) el.dataset.raf = String(requestAnimationFrame(tick));
    else el.textContent = text;
  };
  tick();
}
