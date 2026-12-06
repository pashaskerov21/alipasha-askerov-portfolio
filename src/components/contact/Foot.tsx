"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { scrollToElement } from "@/components/site/scroll";
import { CITY, NAME } from "./data";
import { useBakuClock } from "./useContact";
import s from "./foot.module.css";

/** The last line of the site (Contact is the last section): name, Baku time, back to top. */
export default function Foot() {
  const time = useBakuClock();
  // the year is written after mount: a clock read during prerender would make the page dynamic
  const year = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (year.current) year.current.textContent = String(new Date().getFullYear()); }, []);
  const top = () => scrollToElement(document.body);
  return (
    <footer className={s.foot}>
      <span>© <span ref={year} /> {NAME}</span>
      <span>{CITY} <b>{time || "--:--"}</b> GMT+4</span>
      <span>Built with Next.js · GSAP</span>
      <Link href="/playground" className={s.play}><i className={s.tri} /> Playground</Link>
      <button type="button" onClick={top}>Back to top ↑</button>
    </footer>
  );
}
