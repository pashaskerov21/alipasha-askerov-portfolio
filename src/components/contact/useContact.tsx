"use client";

import { useActionState, useEffect, useState } from "react";
import { sendMessage, type Field } from "./action";
import { INITIAL, bakuTime } from "./data";

/**
 * The contact form state: the server action and its reply. Put <Hidden /> (the honeypot) inside
 * the <form>; key the form on `formKey` so a failed send refills it from `state.values` and a sent
 * one clears it.
 */
export function useContact() {
  const [state, action, pending] = useActionState(sendMessage, INITIAL);
  const err = (f: Field) => state.errors?.[f];
  const val = (f: Field | "company" | "topic") => state.values?.[f] ?? "";

  return { state, action, pending, err, val, formKey: state.at };
}

/** The honeypot. Off-screen, not display:none, so naive bots still fill it. */
export function Hidden() {
  return (
    <div aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
      <label>Website <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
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
