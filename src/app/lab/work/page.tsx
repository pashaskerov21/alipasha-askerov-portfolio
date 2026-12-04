import type { Metadata } from "next";
import Link from "next/link";
import s from "../_ui/compare.module.css";
import Frame from "../_ui/Frame";
import { VARIANTS } from "./_variants/meta";
import { WorkData } from "@/data";

export const metadata: Metadata = { title: "Lab — 03 Work", robots: { index: false } };

/** Every Work variant side by side: desktop (1440×900) next to phone (390×844). Both frames are live. */
export default function WorkLabCompare() {
  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.mono}><span className={s.signal}>●</span> Lab — 03 Work</p>
        <h1 className={s.h1}>The chosen way to show the record — B, Contact Sheet.</h1>
        <p className={s.note}>
          It reads the curated data ({WorkData.length} units in four tiers). The frames are live: scroll inside them, hover, click.
          On a phone, open a variant full-screen instead. Raw captures are at <Link href="/lab/shots" style={{ borderBottom: "1px solid var(--signal)" }}>/lab/shots</Link>.
        </p>
      </header>

      {VARIANTS.map((v) => (
        <section key={v.key} className={s.variant}>
          <div className={s.info}>
            <h2 className={s.h2}>
              <span className={s.signal}>{v.key.toUpperCase()}</span> — {v.name}
              <br /><span className={s.mono} style={{ color: "var(--dim)" }}>{v.images ? "with captures" : "no images"}</span>
            </h2>
            <dl className={s.desc}>
              <dt>Desktop</dt><dd>{v.desktop}</dd>
              <dt>Mobile</dt><dd>{v.mobile}</dd>
            </dl>
            <Link className={s.open} href={`/lab/work/${v.key}`} target="_blank">Open full-screen ↗</Link>
          </div>
          <div className={s.frames}>
            <Frame className={s.desk} src={`/lab/work/${v.key}`} w={1440} h={900} title={`${v.name} — desktop`} />
            <Frame className={s.phone} src={`/lab/work/${v.key}`} w={390} h={844} title={`${v.name} — phone`} />
          </div>
        </section>
      ))}
    </main>
  );
}
