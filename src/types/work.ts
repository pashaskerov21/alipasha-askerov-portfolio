/** 03 Work — curated project record. One source for every Work variant. */

export type WorkTier = "selected" | "contribution" | "archive" | "tool";
export type WorkEra = "adu" | "safaroff" | "proton" | "freelance" | "own";
export type WorkStatus = "live" | "store" | "internal" | "staging" | "offline";

export type WorkLink = { label: string; href: string };
export type WorkPerson = { name: string; role: string };

/** Captures in /public/projects/v2/shots: `${slug}-d1|d2|m1.webp`. */
export type WorkShots = {
  /** desktop 1440×900 */ d1?: string;
  /** desktop, one screen down */ d2?: string;
  /** phone 390×844 @2x */ m1?: string;
  /** native app screens (450×1000) */ screens?: { src: string; label: string }[];
  /** a single-colour SVG logo, drawn with a CSS mask */ mark?: string;
};

/** A real-world moment tied to the project (an official launch, a talk): photo, caption and sources. */
export type WorkMilestone = {
  label: string;
  title: string;
  text: string;
  photo: { src: string; w: number; h: number; alt: string; caption: string };
  links: WorkLink[];
};

export type WorkItem = {
  slug: string;
  title: string;
  /** who it was for, when it is not obvious from the title */
  client?: string;
  tier: WorkTier;
  era: WorkEra;
  /** what it is: "Mobile app", "State portal", … */
  kind: string;
  /** what I did, short: "Solo frontend", "Joined mid-project" */
  role: string;
  stack: string[];
  /** one sentence */
  summary: string;
  /** selected work only: what made it hard / what I built */
  highlights?: string[];
  team?: WorkPerson[];
  milestone?: WorkMilestone;
  links: WorkLink[];
  status: WorkStatus;
  shots: WorkShots;
  /** a note shown next to the title, e.g. "2 versions" */
  note?: string;
};

export type WorkEraInfo = { id: WorkEra; label: string; org: string; period: string };
