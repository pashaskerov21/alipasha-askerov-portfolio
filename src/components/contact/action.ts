"use server";

/**
 * 05 Contact — the one server action every contact variant posts to.
 *
 * The message goes out through the EmailJS REST API, called from the server. The keys live in
 * env vars (see .env.example) and never reach the browser. EmailJS needs "Allow EmailJS API for
 * non-browser applications" on (Account → Security) for a server call to be accepted.
 *
 * Spam: a hidden honeypot field and a minimum fill time. Bots fill every field and post at once.
 */

export type Field = "name" | "email" | "message";
export type SendState = {
  status: "idle" | "ok" | "error";
  /** a short line for the status area (read out by screen readers) */
  note: string;
  errors?: Partial<Record<Field, string>>;
  /** what was typed, so a failed send can put it back in the form */
  values?: Partial<Record<Field | "company" | "topic", string>>;
  /** changes on every reply, so the form can re-key and reset */
  at: number;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_FILL_MS = 1500;

export async function sendMessage(_prev: SendState, form: FormData): Promise<SendState> {
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const values = { name: get("name"), email: get("email"), message: get("message"), company: get("company"), topic: get("topic") };
  const at = Date.now();

  const errors: SendState["errors"] = {};
  if (values.name.length < 2) errors.name = "Your name, please.";
  else if (values.name.length > 80) errors.name = "That name is too long.";
  if (!EMAIL.test(values.email)) errors.email = "An email I can answer to.";
  if (values.message.length < 10) errors.message = "A few more words, please.";
  else if (values.message.length > 4000) errors.message = "Keep it under 4000 characters.";
  if (Object.keys(errors).length) return { status: "error", note: "Check the marked fields.", errors, values, at };

  // bots (checked after validation, so a person who hits send too early still sees the errors): the honeypot is filled, or the form came back faster than a person can type
  const started = Number(get("t0")) || 0;
  if (get("website") || (started && at - started < MIN_FILL_MS)) {
    return { status: "ok", note: "Message sent.", at };
  }

  const env = {
    service_id: process.env.EMAILJS_SERVICE_ID,
    template_id: process.env.EMAILJS_TEMPLATE_ID,
    user_id: process.env.EMAILJS_PUBLIC_KEY,
    accessToken: process.env.EMAILJS_PRIVATE_KEY,
  };

  if (!env.service_id || !env.template_id || !env.user_id) {
    // not wired yet: in dev, pretend it went out so the forms can be tried
    if (process.env.NODE_ENV !== "production") {
      console.info("[contact] EmailJS env not set; dry run:", { ...values, message: values.message.slice(0, 80) });
      return { status: "ok", note: "Dry run: the form works, EmailJS keys are not set yet.", at };
    }
    return { status: "error", note: "The form is offline. Write to me by email instead.", values, at };
  }

  try {
    const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...env,
        // the names the old EmailJS template already uses, plus the new optional ones
        template_params: {
          user_name: values.name,
          user_email: values.email,
          user_message: values.message,
          company: values.company || "—",
          topic: values.topic || "—",
        },
      }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return { status: "ok", note: "Message sent. I usually answer within a day or two.", at };
  } catch (err) {
    console.error("[contact] send failed:", err);
    return { status: "error", note: "It did not go through. Try again, or write to me by email.", values, at };
  }
}
