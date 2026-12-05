"use server";

/**
 * 05 Contact — the one server action every contact variant posts to.
 *
 * The message goes out through the EmailJS REST API, called from the server. The keys live in
 * env vars (see .env.example) and never reach the browser. EmailJS needs "Allow EmailJS API for
 * non-browser applications" on (Account → Security) for a server call to be accepted.
 *
 * Spam: a hidden honeypot field that people never see and bots fill in.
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

/**
 * The email body: the letter exactly as the form reads, then the brief if one was written.
 * "from <company>" only when a company was given.
 */
function compose(v: { name: string; email: string; message: string; company: string; topic: string }) {
  const from = v.company ? ` from ${v.company}` : "";
  const topic = (v.topic || "something else").toLowerCase();
  const letter = `Hi Alipasha, I'm ${v.name}${from}. I'd like to talk about ${topic}. You can reach me at ${v.email}.`;
  return v.message ? `${letter}\n\nThe brief:\n${v.message}` : letter;
}

export async function sendMessage(_prev: SendState, form: FormData): Promise<SendState> {
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const values = { name: get("name"), email: get("email"), message: get("message"), company: get("company"), topic: get("topic") };
  const at = Date.now();

  // only the name and an address to answer are required; the brief is optional
  const errors: SendState["errors"] = {};
  if (!values.name) errors.name = "Your name, please.";
  if (!EMAIL.test(values.email)) errors.email = "An email I can answer to.";
  if (Object.keys(errors).length) return { status: "error", note: "Check the marked fields.", errors, values, at };

  // bots fill the hidden honeypot field; they get a quiet "sent" and nothing goes out
  if (get("website")) {
    return { status: "ok", note: "Message sent.", at };
  }

  const env = {
    service_id: process.env.EMAILJS_SERVICE_ID,
    template_id: process.env.EMAILJS_TEMPLATE_ID,
    user_id: process.env.EMAILJS_PUBLIC_KEY,
    // only when set (EmailJS "Use Private Key"); undefined drops out of the JSON body
    accessToken: process.env.EMAILJS_PRIVATE_KEY || undefined,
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
        // the names the EmailJS template already uses; user_message carries the whole letter
        template_params: {
          user_name: values.name,
          user_email: values.email,
          user_message: compose(values),
          brief: values.message || "—",
          company: values.company || "—",
          topic: values.topic || "—",
        },
      }),
      cache: "no-store",
    });
    if (!res.ok) {
      const why = `EmailJS ${res.status}: ${(await res.text()).slice(0, 200)}`;
      console.error("[contact]", why);
      // in dev, show the reason EmailJS gives (wrong key, API disabled for servers, template field...)
      return { status: "error", note: process.env.NODE_ENV === "production" ? "It did not go through. Try again, or write to me by email." : why, values, at };
    }
    return { status: "ok", note: "Message sent. I usually answer within a day or two.", at };
  } catch (err) {
    console.error("[contact] send failed:", err);
    return { status: "error", note: "It did not go through. Try again, or write to me by email.", values, at };
  }
}
