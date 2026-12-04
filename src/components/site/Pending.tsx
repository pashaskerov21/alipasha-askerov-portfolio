import type { NavItem } from "@/components/header/data";
import s from "./pending.module.css";

/** A section that is not designed yet: holds its place (and its anchor) in the page. */
export default function Pending({ item }: { item: NavItem }) {
  return (
    <section id={item.id} className={s.sec}>
      <p className={s.kicker}><span className={s.sig}>■</span> {item.n} — {item.label}</p>
      <h2 className={s.title}>{item.label}</h2>
      <p className={s.note}>In design — coming next.</p>
    </section>
  );
}
