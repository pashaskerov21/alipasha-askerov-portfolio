import type { Metadata } from "next";
import Link from "next/link";
import s from "./not-found.module.css";

export const metadata: Metadata = { title: "404 — Signal lost · Alipasha Askerov" };

/** 404: unmatched URLs and `notFound()`. The same graphite, mono labels and orange signal as the rest of the site. */
export default function NotFound() {
  return (
    <main className={s.page}>
      <p className={s.top}><span>Error</span><span>Route not found</span></p>
      <div className={s.mid}>
        <p className={s.code} aria-hidden>
          4<span className={s.zero}><svg viewBox="0 0 64 32" aria-hidden><path d="M0 18H13L16 18L19 13L22 18H27L30 22L34 3L38 29L41 18H47L50 15L53 18H64" /></svg></span>4
        </p>
        <h1 className={s.title}>Signal lost.</h1>
        <p className={s.text}>This page does not exist, or it has moved. The pipeline is still running — head back to the start.</p>
        <p className={s.links}>
          <Link href="/" className={s.go}>Back to the site <i aria-hidden>↗</i></Link>
          <Link href="/playground" className={s.alt}>Play Game</Link>
        </p>
      </div>
      <p className={s.bot}><span>404</span><span>Alipasha Askerov</span></p>
    </main>
  );
}
