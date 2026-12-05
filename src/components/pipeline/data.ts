import Info from "@/data/Information";
import WorkData from "@/data/Work";
import type { WorkEra } from "@/types/work";

/**
 * 02 Pipeline — the career as a signal path: education feeds in, each job is a station.
 * Built from src/data/Information.ts (experience + education); `units` counts the
 * projects of that station in the Work record, so both sections tell the same story.
 */
export type Station = {
  id: string;
  /** IN.01 for schooling, STN.01… for jobs */
  code: string;
  lane: "edu" | "work";
  /** decimal years, e.g. 10/2022 → 2022.75 */
  from: number;
  /** null while it is still running */
  to: number | null;
  period: string;
  title: string;
  sub: string;
  summary: string;
  points: string[];
  stack: string[];
  /** projects from this station in the Work section */
  units: number;
  era?: WorkEra;
  status: "done" | "live";
};

/** The time axis every variant draws on. */
export const AXIS = { from: 2018, to: 2027 } as const;

const ym = (s: string) => {
  const [m, y] = s.split("/").map(Number);
  return y + (m - 1) / 12;
};
const units = (era: WorkEra) => WorkData.filter((w) => w.era === era).length;

function job(id: number, code: string, era: WorkEra, summary: string, stack: string[]): Station {
  const e = Info.experience.find((x) => x.id === id)!;
  const live = e.end === "current";
  return {
    id: era,
    code,
    lane: "work",
    from: ym(e.start),
    to: live ? null : ym(e.end),
    period: `${e.start} — ${live ? "now" : e.end}`,
    title: e.company,
    sub: e.description ? `${e.position} · ${e.description}` : e.position,
    summary,
    points: e.responsibilities,
    stack,
    units: units(era),
    era,
    status: live ? "live" : "done",
  };
}

function school(id: number, code: string, degree: string, summary: string): Station {
  const e = Info.education.find((x) => x.id === id)!;
  return {
    id: `edu-${id}`,
    code,
    lane: "edu",
    from: Number(e.start) + 8 / 12,
    to: Number(e.end) + 5 / 12,
    period: `${e.start} — ${e.end}`,
    title: e.field,
    sub: `${degree} · ${e.univercity}`,
    summary,
    points: [],
    stack: [],
    units: 0,
    status: "done",
  };
}

export const STATIONS: Station[] = [
  school(1, "IN.01", "B.Sc.", "Control loops, signals and feedback. Four years of automation engineering: the discipline under everything since."),
  school(2, "IN.02", "M.Sc.", "A master's in automating technological processes, finished alongside the first full-time job."),
  job(3, "STN.01", "proton", "Joined as a frontend intern and earned a full-time seat. Shipped a complete Laravel CMS solo (auth, admin, AZ/EN/RU, SEO) and mentored the next interns.", ["Laravel", "PHP", "Next.js", "TypeScript", "SCSS", "MySQL"]),
  job(2, "STN.02", "safaroff", "Enterprise and government products with React, Next.js, Vue and Angular: complex multi-step forms, WebSocket AI chat, Agile teams.", ["React", "Next.js", "Vue.js", "Angular", "TypeScript", "WebSocket"]),
  job(1, "STN.03", "adu", "Leading a cross-platform AI assistant for students: React Native, Next.js and Node, with language models over a knowledge base built from university documents.", ["React Native", "Next.js", "TypeScript", "Node.js", "Express", "LLM"]),
].sort((a, b) => a.from - b.from);

export const endOf = (s: Station) => s.to ?? AXIS.to;
/** "2022.75" → "10/2022" style label for readouts */
export const stamp = (y: number) => `${String(Math.floor((y % 1) * 12 + 1e-6) + 1).padStart(2, "0")}/${Math.floor(y)}`;
