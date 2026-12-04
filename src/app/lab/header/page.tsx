import type { Metadata } from "next";
import Link from "next/link";
import s from "../_ui/compare.module.css";
import Frame from "../_ui/Frame";
import { VARIANTS } from "./_variants/meta";

export const metadata: Metadata = { title: "Lab — 01 HUD / Header", robots: { index: false } };

/** Every header variant side by side: desktop (1440×900) next to phone (390×844). Both frames are live. */
export default function HeaderLab() {
  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.mono}><span className={s.signal}>●</span> Lab — 01 HUD / Header</p>
        <h1 className={s.h1}>Four headers, each with its own mobile menu.</h1>
        <p className={s.note}>
          The frames are live: scroll inside them, hover the links, open the menu on the phone.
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
            <Link className={s.open} href={`/lab/header/${v.key}`} target="_blank">Open full-screen ↗</Link>
          </div>
          <div className={s.frames}>
            <Frame className={s.desk} src={`/lab/header/${v.key}`} w={1440} h={900} title={`${v.name} — desktop`} />
            <Frame className={s.phone} src={`/lab/header/${v.key}`} w={390} h={844} title={`${v.name} — phone`} />
          </div>
        </section>
      ))}
    </main>
  );
}
