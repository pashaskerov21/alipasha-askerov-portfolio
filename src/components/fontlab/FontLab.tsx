"use client";

import { useState, useSyncExternalStore } from "react";
import type { FontOption } from "./fonts";
import s from "./fontlab.module.css";

type Pick = { title: string; text: string; mono: string };
const KEY = "lab-fonts";
const DEFAULT: Pick = { title: "inter-tight", text: "inter-tight", mono: "jetbrains" };

// the choice lives in localStorage, so it survives reloads and is shared by every lab tab
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  addEventListener("storage", f);
  return () => { listeners.delete(f); removeEventListener("storage", f); };
};
const read = () => localStorage.getItem(KEY);
const write = (p: Pick) => { localStorage.setItem(KEY, JSON.stringify(p)); listeners.forEach((f) => f()); };

/**
 * Lab only: wraps the page and swaps its typefaces live. Titles, running text and the
 * mono labels each have their own row of choices; every button is set in its own face.
 */
export default function FontLab({ classes, title, text, mono, children }: {
  classes: string; title: FontOption[]; text: FontOption[]; mono: FontOption[]; children: React.ReactNode;
}) {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const pick: Pick = { ...DEFAULT, ...(raw ? (JSON.parse(raw) as Partial<Pick>) : {}) };
  const [open, setOpen] = useState(false);

  const t = title.find((f) => f.id === pick.title) ?? title[0];
  const x = text.find((f) => f.id === pick.text) ?? text[0];
  const m = mono.find((f) => f.id === pick.mono) ?? mono[0];

  const rows: { key: keyof Pick; label: string; note: string; list: FontOption[] }[] = [
    { key: "title", label: "Title", note: "headings, project names", list: title },
    { key: "text", label: "Text", note: "summaries, lists, body", list: text },
    { key: "mono", label: "Labels", note: "HUD, tags, menu", list: mono },
  ];

  return (
    <div
      className={`${classes} ${s.wrap}`}
      style={{
        "--font-display": `var(${t.v})`,
        "--track-k": t.track ?? 1,
        "--font-sans": `var(${x.v})`,
        "--font-mono": `var(${m.v})`,
      } as React.CSSProperties}
    >
      <aside className={s.panel} data-open={open ? "" : undefined} aria-label="Font lab">
        <button type="button" className={s.toggle} onClick={() => setOpen(!open)} aria-expanded={open}>
          <span>Aa</span> Fonts <b>{t.label} / {x.label} / {m.label}</b> <i aria-hidden>{open ? "−" : "+"}</i>
        </button>
        {open && (
          <div className={s.rows}>
            {rows.map((r) => (
              <div key={r.key} className={s.row}>
                <p className={s.label}>{r.label}<span>{r.note}</span></p>
                <div className={s.opts}>
                  {r.list.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={pick[r.key] === f.id}
                      style={{ fontFamily: `var(${f.v})` }}
                      onClick={() => write({ ...pick, [r.key]: f.id })}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button type="button" className={s.reset} onClick={() => write(DEFAULT)}>Reset</button>
          </div>
        )}
      </aside>
      {children}
    </div>
  );
}
