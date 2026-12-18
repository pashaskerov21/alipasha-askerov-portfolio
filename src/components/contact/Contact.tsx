"use client";

import { useRef } from "react";
import { useKinetic } from "@/components/motion/kinetic";
import { CHANNELS, NAME, REPLY, STATUS, TOPICS } from "./data";
import { Hidden, useContact } from "./useContact";
import Foot from "./Foot";
import Ripple from "./Ripple";
import s from "./contact.module.css";

const FIRST = NAME.split(" ")[0];

/**
 * 05 Contact — "Letter" (chosen from the Contact prototypes). A sentence in large type with the fields set
 * into it as blanks, then the brief. Posts to the server action in ./action.ts (EmailJS from the
 * server; keys in env). Behind it, a ripple field (./Ripple). Contact is the last section, so it ends with the site footer.
 */
export default function Contact() {
  const { state, action, pending, err, val, formKey } = useContact();
  const bad = Object.values(state.errors ?? {});
  const root = useRef<HTMLElement>(null);
  useKinetic(root);

  return (
    <section id="contact" ref={root} className={s.sec}>
      <Ripple sent={state.status === "ok" ? state.at : 0} />
      <header className={s.head}>
        <p className={s.kicker}><span className={s.sig}>■</span> <span data-decode>05 — Contact</span></p>
        <p className={`${s.mono} ${s.meta}`}><span className={s.pulse} /><span>{STATUS}</span><span className={s.sep} aria-hidden> · </span><span>{REPLY}</span></p>
      </header>

      <form key={formKey} action={action} className={s.form} noValidate autoComplete="off">
        <Hidden />
        <p className={s.letter}>
          Hi {FIRST}, I&apos;m{" "}
          <input name="name" autoComplete="off" placeholder="your name" defaultValue={val("name")} aria-label="Your name" aria-invalid={!!err("name")} />
          {" "}from{" "}
          <input name="company" autoComplete="off" placeholder="company" defaultValue={val("company")} aria-label="Company, optional" />
          . I&apos;d like to talk about{" "}
          <span className={s.sel}>
            <select name="topic" defaultValue={val("topic") || TOPICS[0]} aria-label="Topic">
              {TOPICS.map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}
            </select>
          </span>
          . You can reach me at{" "}
          <input name="email" type="email" autoComplete="off" spellCheck={false} placeholder="your email" defaultValue={val("email")} aria-label="Your email" aria-invalid={!!err("email")} />
          .
        </p>

        <label className={s.brief}>
          <span className={s.kicker}>The brief <span className={s.opt}>(optional)</span></span>
          <textarea name="message" autoComplete="off" rows={4} placeholder="A few lines about what you need, and when." defaultValue={val("message")} aria-invalid={!!err("message")} />
        </label>

        <div className={s.sign}>
          <button type="submit" className={s.send} disabled={pending} data-mag>
            {pending ? "Sealing…" : "Send the letter"} <span aria-hidden="true">→</span>
          </button>
          <div className={s.notes} aria-live="polite">
            {bad.length > 0 && <p className={s.err}>{bad.join(" · ")}</p>}
            <p className={s.status} data-s={state.status}>{state.note}</p>
          </div>
        </div>
      </form>

      <nav className={s.ps} aria-label="Other channels">
        <span className={s.kicker}>P.S. Or find me on</span>
        {CHANNELS.map((ch) => (
          <a key={ch.short} href={ch.href} target={ch.href.startsWith("mailto:") ? undefined : "_blank"} rel="noreferrer">{ch.label} ↗</a>
        ))}
      </nav>

      <Foot />
    </section>
  );
}
