import WorkData from "@/data/Work";
import { STATIONS } from "@/components/pipeline/data";

/**
 * 03 Stack — the toolkit as layers of a system. `core` marks the twelve tools chosen as the
 * headline stack; `units` and `at` are counted, not claimed: how many projects in the Work record
 * list the tool, and which Pipeline stations used it.
 */
export type LayerId = "interface" | "language" | "styling" | "state" | "server" | "ai" | "ops";
export type Layer = { id: LayerId; n: string; label: string; note: string };
export type Tool = {
  id: string;
  name: string;
  layer: LayerId;
  core: boolean;
  /** single-colour-safe logo in /public/skills, when there is one */
  logo?: string;
  /** short mark for tools drawn as letters (no logo, or a logo that is a filled badge) */
  abbr: string;
  /** projects in the Work record that list it */
  units: number;
  titles: string[];
  /** Pipeline station codes where it was used */
  at: string[];
};

export const LAYERS: Layer[] = [
  { id: "interface", n: "L1", label: "Interface", note: "Frameworks the screens are built in" },
  { id: "language", n: "L2", label: "Language", note: "What it is written in" },
  { id: "styling", n: "L3", label: "Styling", note: "How it looks" },
  { id: "state", n: "L4", label: "Data & state", note: "How it moves data" },
  { id: "server", n: "L5", label: "Server", note: "What answers the requests" },
  { id: "ai", n: "L6", label: "AI", note: "Models in the loop" },
  { id: "ops", n: "L7", label: "Ops", note: "How it is tested and shipped" },
];

// [id, name, layer, core, logo, names this tool goes by in Work / Pipeline records]
const RAW: [string, string, LayerId, boolean, string | null, string[]][] = [
  ["react", "React", "interface", true, "react.svg", ["React", "React JS"]],
  ["next", "Next.js", "interface", true, null, ["Next.js", "Next JS"]],
  ["react-native", "React Native", "interface", true, "react.svg", ["React Native"]],
  ["expo", "Expo", "interface", false, null, ["Expo"]],
  ["angular", "Angular", "interface", true, "angular.png", ["Angular"]],
  ["vue", "Vue", "interface", true, "vue.png", ["Vue", "Vue.js"]],
  ["three", "Three.js", "interface", true, null, ["Three.js"]],
  ["r3f", "React Three Fiber", "interface", false, null, ["React Three Fiber", "R3F"]],
  ["gsap", "GSAP", "interface", true, null, ["GSAP"]],
  ["framer", "Framer Motion", "interface", false, null, ["Framer Motion"]],
  ["lenis", "Lenis", "interface", false, null, ["Lenis"]],
  ["jquery", "jQuery", "interface", false, "jquery.png", ["jQuery"]],

  ["ts", "TypeScript", "language", true, null, ["TypeScript"]],
  ["js", "JavaScript", "language", true, null, ["JavaScript"]],
  ["php", "PHP", "language", false, null, ["PHP", "Laravel", "Laravel Blade"]],
  ["html", "HTML", "language", false, "html.svg", ["HTML"]],
  ["css", "CSS", "language", false, "css.svg", ["CSS"]],

  ["tailwind", "Tailwind CSS", "styling", true, "tailwindcss.svg", ["Tailwind", "Tailwind CSS"]],
  ["scss", "SCSS", "styling", false, "sass.svg", ["SCSS"]],
  ["mui", "Material UI", "styling", false, "material-ui.svg", ["Material UI"]],
  ["styled", "Styled Components", "styling", false, "styled-components.svg", ["Styled Components"]],
  ["bootstrap", "Bootstrap", "styling", false, "bootstrap.png", ["Bootstrap"]],

  ["rest", "REST APIs", "state", false, null, ["REST", "REST API"]],
  ["redux", "Redux", "state", false, "redux.svg", ["Redux"]],
  ["zustand", "Zustand", "state", false, null, ["Zustand"]],
  ["router", "React Router", "state", false, "react-router.svg", ["React Router"]],
  ["axios", "Axios", "state", false, "axios.png", ["Axios"]],
  ["formik", "Formik", "state", false, "formik.png", ["Formik"]],
  ["ws", "WebSocket", "state", false, null, ["WebSocket"]],

  ["laravel", "Laravel", "server", true, "laravel.svg", ["Laravel", "Laravel Blade"]],
  ["node", "Node.js", "server", true, "nodejs.svg", ["Node.js", "Node JS"]],
  ["express", "Express", "server", false, null, ["Express"]],
  ["mysql", "MySQL", "server", false, null, ["MySQL"]],
  ["supabase", "Supabase", "server", false, null, ["Supabase"]],

  ["claude", "Claude", "ai", false, "claude.svg", ["Claude"]],
  ["llm", "LLM APIs", "ai", false, null, ["LLM"]],
  ["rag", "RAG", "ai", false, null, ["RAG"]],

  ["git", "Git", "ops", false, "git.svg", ["Git", "GIT"]],
  ["vercel", "Vercel", "ops", false, null, ["Vercel"]],
  ["cloudflare", "Cloudflare", "ops", false, null, ["Cloudflare"]],
  ["cpanel", "cPanel", "ops", false, null, ["cPanel"]],
  ["cicd", "CI/CD", "ops", false, null, ["CI/CD", "GitHub Actions"]],
  ["jest", "Jest", "ops", false, null, ["Jest"]],
];

// TypeScript, JavaScript and Next.js logos are filled badges: in one colour they read as blobs, so they are set as letters
const ABBR: Record<string, string> = { next: "N", ts: "TS", js: "JS", three: "3D", gsap: "GS", php: "PHP", ws: "WS", express: "EX", mysql: "SQL", llm: "LLM", rag: "RAG", vercel: "▲", cloudflare: "CF", r3f: "R3F", expo: "EXP", framer: "FM", lenis: "LN", rest: "API", zustand: "ZU", supabase: "SB", cpanel: "CP", cicd: "CI", jest: "JE" };

export const TOOLS: Tool[] = RAW.map(([id, name, layer, core, logo, names]) => {
  const used = WorkData.filter((w) => w.stack.some((x) => names.includes(x)));
  return {
    id,
    name,
    layer,
    core,
    logo: logo ? `/skills/${logo}` : undefined,
    abbr: ABBR[id] ?? name.slice(0, 2),
    units: used.length,
    titles: used.map((w) => w.title),
    at: STATIONS.filter((s) => s.stack.some((x) => names.includes(x))).map((s) => s.code),
  };
});

export const CORE = TOOLS.filter((t) => t.core);
export const inLayer = (l: LayerId) => TOOLS.filter((t) => t.layer === l);

/** Tools that ship together: one edge per pair listed in the same Work project, weighted by count. */
export const LINKS: { a: string; b: string; w: number }[] = (() => {
  const m = new Map<string, number>();
  for (const w of WorkData) {
    const ids = TOOLS.filter((t) => t.titles.includes(w.title)).map((t) => t.id);
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const k = `${ids[i]}|${ids[j]}`;
        m.set(k, (m.get(k) ?? 0) + 1);
      }
  }
  return [...m].map(([k, w]) => { const [a, b] = k.split("|"); return { a, b, w }; });
})();
