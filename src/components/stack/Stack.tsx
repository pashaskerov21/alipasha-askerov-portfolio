"use client";

import { useRef, useState } from "react";
import { LAYERS, inLayer, type LayerId, type Tool } from "./data";
import { gsap, useGSAP, reduced } from "@/components/work/kit";
import s from "./stack.module.css";
import { useKinetic } from "@/components/motion/kinetic";

/** A tool's logo in one colour, or its letter mark when the logo is a filled badge or missing. */
function Mark({ t, className }: { t: Tool; className: string }) {
  return t.logo
    ? <i className={`${s.logo} ${className}`} style={{ "--src": `url(${t.logo})` } as React.CSSProperties} aria-hidden />
    : <i className={`${s.glyph} ${className}`} aria-hidden>{t.abbr}</i>;
}

/**
 * 03 Stack — "Shell" (chosen from the Stack prototypes). The toolkit as a terminal session:
 * `stack tree` prints the seven layers as folders, every tool a file. The commands along the top
 * re-run it for one layer; the command types itself, the output prints line by line. Point at a
 * file for its logo and layer in the status bar.
 */
export default function Stack() {
  const root = useRef<HTMLElement>(null);
  const first = useRef(true);
  useKinetic(root);
  const [layer, setLayer] = useState<LayerId | "all">("all");
  const [cur, setCur] = useState<Tool | null>(null);
  const shown = layer === "all" ? LAYERS : LAYERS.filter((l) => l.id === layer);
  const cmd = layer === "all" ? "stack tree --all" : `stack tree ./${layer}`;

  useGSAP(() => {
    if (reduced()) return;
    gsap.from("[data-rv]", { autoAlpha: 0, y: 28, duration: 1, ease: "expo.out", stagger: 0.08, scrollTrigger: { trigger: root.current, start: "top 75%" } });
  }, { scope: root });

  // print the output line by line, on first sight and on every new command
  useGSAP(() => {
    if (reduced()) return;
    const st = first.current ? { scrollTrigger: { trigger: "[data-term]", start: "top 70%" } } : {};
    first.current = false;
    gsap.from("[data-line]", { autoAlpha: 0, x: -10, duration: 0.25, ease: "power2.out", stagger: 0.022, delay: 0.45, ...st });
  }, { scope: root, dependencies: [layer], revertOnUpdate: true });

  const curLayer = cur && LAYERS.find((l) => l.id === cur.layer)!;

  return (
    <section id="stack" ref={root} className={s.sec}>
      <header className={s.head}>
        <p className={s.kicker}><span className={s.sig}>■</span> <span data-decode>03 — Stack</span></p>
        <h2 className={s.title} data-assemble>What I<br /><span className={s.dim}>build with.</span></h2>
      </header>

      <div className={s.term} data-term data-rv>
        <div className={s.bar}><i /><i /><i /><span>alipasha@baku: ~/stack</span></div>
        <nav className={s.cmds} aria-label="Filter by layer">
          {[{ id: "all" as const, label: "--all" }, ...LAYERS.map((l) => ({ id: l.id, label: `./${l.id}` }))].map((t) => (
            <button key={t.id} type="button" aria-pressed={layer === t.id} onClick={() => setLayer(t.id)}>{t.label}</button>
          ))}
        </nav>

        <div className={s.body} onPointerLeave={() => setCur(null)}>
          <p className={s.prompt}><span className={s.ps}>~/stack $</span> <span key={cmd} className={s.cmd} style={{ "--len": cmd.length } as React.CSSProperties}>{cmd}</span></p>
          <div className={s.out} data-one={layer !== "all" ? "" : undefined}>
            {shown.map((l) => (
              <div key={l.id} className={s.dir}>
                <p className={s.dname} data-line><b>{l.n}</b> {l.id}/ <span># {l.note.toLowerCase()}</span></p>
                <ul>
                  {inLayer(l.id).map((t, i, a) => (
                    <li key={t.id} data-line>
                      <button type="button" className={s.file} data-on={cur?.id === t.id ? "" : undefined} onPointerEnter={() => setCur(t)} onFocus={() => setCur(t)} onClick={() => setCur(t)}>
                        <span className={s.branch} aria-hidden>{i === a.length - 1 ? "└──" : "├──"}</span>
                        <Mark t={t} className={s.mark} />
                        {t.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className={s.prompt} data-line><span className={s.ps}>~/stack $</span> <span className={s.caret} /></p>
        </div>

        <p className={s.status} aria-live="polite">
          {cur ? <><Mark t={cur} className={s.smark} /><strong>{cur.name}</strong><span>{curLayer!.n} · {curLayer!.label}</span></> : <span>point at a file</span>}
        </p>
      </div>
    </section>
  );
}
