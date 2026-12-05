import Info from "@/data/Information";
import type { SendState } from "./action";

/** 05 Contact — copy and channels every contact variant reads. No counts, nothing that goes stale. */
export const INITIAL: SendState = { status: "idle", note: "", at: 0 };

export const EMAIL = Info.social.mail;
export const NAME = Info.author_name;
export const CITY = Info.home.location.split(",")[0];
export const TZ = "Asia/Baku";
export const CV = Info.cv;

export const STATUS = "Open to freelance & full-time";
export const REPLY = "Replies within a day or two";

export const CHANNELS: { label: string; short: string; value: string; href: string }[] = [
  { label: "Email", short: "@", value: Info.social.mail, href: `mailto:${Info.social.mail}` },
  { label: "LinkedIn", short: "IN", value: "in/alipasha-askerov", href: Info.social.linkedin },
  { label: "GitHub", short: "GH", value: "pashaskerov21", href: Info.social.github },
  { label: "WhatsApp", short: "WA", value: "Message on WhatsApp", href: Info.social.whatsapp },
];

/** what a message is about (optional; sent as `topic`) */
export const TOPICS = ["Web app", "Mobile app", "AI feature", "Full-time role", "Something else"];

/** local time in Baku, e.g. "14:07" */
export const bakuTime = (d = new Date()) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
