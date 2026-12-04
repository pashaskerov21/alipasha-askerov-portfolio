import type { Metadata } from "next";
import Link from "next/link";
import s from "../_ui/compare.module.css";
import Frame from "../_ui/Frame";
import { VARIANTS } from "./_variants/meta";

export const metadata: Metadata = { title: "Lab — 02 Hero", robots: { index: false } };

/** Every hero variant side by side: desktop (1440×900) next to phone (390×844). Both frames are live. */
export default function HeroLabCompare() {
  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.mono}><span className={s.signal}>●</span> Lab — 02 Hero</p>
        <h1 className={s.h1}>Four heroes, each built for desktop and phone.</h1>
        <p className={s.note}>
          The frames are live: scroll inside them, hover the links, drag where it says so; “With preloader” replays the boot into the hero.
          On a phone, open a variant full-screen instead.
        </p>
      </header>

      {VARIANTS.map((v) => (
        <section key={v.key} className={s.variant}>
          <div className={s.info}>
            <h2 className={s.h2}><span className={s.signal}>{v.key.toUpperCase()}</span> — {v.name}</h2>
            <dl className={s.desc}>
              <dt>Desktop</dt><dd>{v.desktop}</dd>
              <dt>Mobile</dt><dd>{v.mobile}</dd>
            </dl>
            <Link className={s.open} href={`/lab/hero/${v.key}`} target="_blank">Open full-screen ↗</Link>
          </div>
          <div className={s.frames}>
            <Frame className={s.desk} src={`/lab/hero/${v.key}`} w={1440} h={900} title={`${v.name} — desktop`} />
            <Frame className={s.phone} src={`/lab/hero/${v.key}`} w={390} h={844} title={`${v.name} — phone`} />
          </div>
        </section>
      ))}
    </main>
  );
}
