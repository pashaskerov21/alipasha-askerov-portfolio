"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { sendMessage, type Field } from "./action";
import { INITIAL, bakuTime } from "./data";

/**
 * The form state every contact variant shares: the server action, its reply, and the two hidden
 * anti-spam inputs (`hidden`). Spread `hidden` inside the <form>; key the form on `formKey` so
 * a failed send refills it from `state.values` and a sent one clears it.
 */
export function useContact() {
  const [state, action, pending] = useActionState(sendMessage, INITIAL);
  const t0 = useRef<HTMLInputElement>(null);
  const started = useRef(0);

  // the fill timer starts once, after hydration (never during render); a re-keyed form gets the same start
  useEffect(() => {
    if (!started.current) started.current = Date.now();
    if (t0.current) t0.current.value = String(started.current);
  }, [state.at]);

  const err = (f: Field) => state.errors?.[f];
  const val = (f: Field | "company" | "topic") => state.values?.[f] ?? "";

  return { state, action, pending, err, val, formKey: state.at, t0 };
}

/** Honeypot + timer inputs. Off-screen, not display:none, so naive bots still fill them. */
export function Hidden({ t0 }: { t0: React.RefObject<HTMLInputElement | null> }) {
  return (
    <div aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
      <label>Website <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
      <input ref={t0} type="hidden" name="t0" defaultValue="" />
    </div>
  );
}

/** Baku local time, ticking each half minute; empty until mounted so SSR and client agree. */
export function useBakuClock() {
  const [t, set] = useState("");
  useEffect(() => {
    const tick = () => set(bakuTime());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return t;
}
