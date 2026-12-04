import type Lenis from "lenis";

/**
 * Page scrolling, in one place: the Lenis instance and the lock.
 * Anything that must stop the page from scrolling (the boot, the file drawer, the mobile menu)
 * takes a lock by name and releases it when done; the page scrolls again once no lock is held.
 */

let lenis: Lenis | null = null;
const locks = new Set<string>();

function apply() {
  const locked = locks.size > 0;
  // `.scroll-locked` stops native scrolling (touch, keyboard, scrollbar); Lenis stops the wheel
  document.documentElement.classList.toggle("scroll-locked", locked);
  if (locked) lenis?.stop();
  else lenis?.start();
}

export function lockScroll(key: string) {
  locks.add(key);
  apply();
}

export function unlockScroll(key: string) {
  locks.delete(key);
  apply();
}

export function setLenis(instance: Lenis | null) {
  lenis = instance;
  apply();
}

/** Jump straight to a scroll position (used while dragging the scrollbar). */
export function scrollToY(y: number) {
  if (lenis) lenis.scrollTo(y, { immediate: true });
  else scrollTo(0, y);
}

/** Travel to a section: smooth and slow through Lenis, or an instant jump without it. */
export function scrollToElement(el: Element | null) {
  if (!el) return;
  if (lenis) lenis.scrollTo(el as HTMLElement, { duration: 2, easing: (t) => 1 - Math.pow(1 - t, 4) });
  else el.scrollIntoView({ behavior: "auto" });
}
