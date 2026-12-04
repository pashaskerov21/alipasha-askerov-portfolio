import s from "./stage.module.css";
import { NAV } from "@/components/header/data";

/**
 * Stand-in page with every section, so headers and heroes can be tried with real
 * scrolling and active states. Pass `hero` to replace the stand-in hero (it must be a section#index).
 */
export default function Stage({ name, hero, children }: { name: string; hero?: React.ReactNode; children?: React.ReactNode }) {
  const [first, last] = name.toUpperCase().split(" ");
  return (
    <>
      {children}
      <main className={s.main}>
        {hero ?? (
          <section id="index" className={s.hero}>
            <p className={s.kicker}>00 — Index · stand-in hero</p>
            <h1 className={s.name}>{first}<br />{last}</h1>
            <p className={s.lede}>Software Engineer building AI-powered web apps.</p>
          </section>
        )}
        {NAV.map((it, k) => (
          <section key={it.id} id={it.id} className={s.sec}>
            <p className={s.kicker}>{it.n} — {it.label}</p>
            <h2 className={s.title}>{it.label}</h2>
            <div className={s.ph}>
              {Array.from({ length: 6 }, (_, i) => (
                <i key={i} className={k === 0 && i === 1 ? s.light : undefined} />
              ))}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}
