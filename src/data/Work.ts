import type { WorkEraInfo, WorkItem, WorkShots } from "@/types/work";

/**
 * 03 Work — the curated record (replaces Projects.ts for the Work section).
 * Order inside each tier is the order shown. Copy is English; names keep their own spelling.
 */

const dir = "/projects/v2/shots";
/** Pick which captures exist and are worth showing for a slug. */
/** Freshly captured at 2160 × 1350 (cookie banners and widgets removed); a new name so the image cache can't serve the old file. */
const HD_SHOTS = new Set(["safaroff", "pdp", "nca", "mcgf", "marsoverseas"]);
const shots = (slug: string, ...parts: "d1"[]): WorkShots =>
  Object.fromEntries(parts.map((p) => [p, `${dir}/${slug}-${p === "d1" && HD_SHOTS.has(slug) ? "hd" : p}.webp`])) as WorkShots;

const LEGACY_SHOTS = new Set(["inaye", "lucky", "sevgile", "amal", "meladora"]);

const LATIF ={ name: "Lətif Kərim", role: "Design Team Lead" };
const SANAN = { name: "Sənan Tağıyev", role: "Senior Backend Developer" };
const MIKAYIL = { name: "Mikayıl Kərimov", role: "Project Manager" };
const ULDUZ = { name: "Ulduz Quliyeva", role: "Backend Developer" };

export const WORK_ERAS: WorkEraInfo[] = [
  { id: "adu", label: "AI Center", org: "Azerbaijan University of Languages", period: "2026 —" },
  { id: "safaroff", label: "Safaroff", org: "Digital product agency", period: "2025 — 26" },
  { id: "proton", label: "Proton", org: "First studio years", period: "2022 — 24" },
  { id: "own", label: "Own tools", org: "Built for myself", period: "ongoing" },
];

const WorkData: WorkItem[] = [
  // ───────────── selected ─────────────
  {
    slug: "adu-ai-advisor",
    title: "ADU AI Advisor",
    client: "Azerbaijan University of Languages",
    tier: "selected",
    era: "adu",
    kind: "Mobile app · iOS & Android",
    role: "UX/UI design, mobile development, knowledge base",
    stack: ["React Native", "TypeScript", "RAG", "JSON"],
    summary: "A mobile AI assistant for Azerbaijan University of Languages that answers students' questions on academic regulations, examinations, grading, scholarships, faculties and staff, based on official university documentation.",
    highlights: [
      "Designed the UX/UI and developed the iOS and Android application in React Native; released on the App Store and Google Play.",
      "Built the knowledge base: collected documentation from university departments, structured it as JSON and prepared it for retrieval-augmented generation (RAG).",
      "Implemented three modules: AI chat, psychological support, and a study notebook that turns uploaded documents into flashcards, quizzes, audio summaries and mind maps.",
      "Worked with the backend and AI engineers on API integration.",
    ],
    team: [
      { name: "Tural Əliyev", role: "Senior Software Engineer" },
      { name: "Mülkixan Ələsgərov", role: "Project Manager" },
      { name: "Strategic Development & Planning Dept.", role: "University data" },
    ],
    links: [
      { label: "App Store", href: "https://apps.apple.com/az/app/adu-ai-advisor/id6801330041" },
      { label: "Google Play", href: "https://play.google.com/store/apps/details?id=com.pashaskerov21steam.aulaiadvisor" },
    ],
    status: "store",
    shots: {
      screens: [
        { src: "/projects/adu-ai-advisor/screens/chat.jpg", label: "Chat" },
        { src: "/projects/adu-ai-advisor/screens/notebook.jpg", label: "Notebook" },
        { src: "/projects/adu-ai-advisor/screens/map.jpg", label: "Mind map" },
        { src: "/projects/adu-ai-advisor/screens/support-1.jpg", label: "Support" },
        { src: "/projects/adu-ai-advisor/screens/flashcards.jpg", label: "Flashcards" },
        { src: "/projects/adu-ai-advisor/screens/quiz.jpg", label: "Quiz" },
        { src: "/projects/adu-ai-advisor/screens/audio.jpg", label: "Audio summary" },
        { src: "/projects/adu-ai-advisor/screens/support-2.jpg", label: "Support" },
      ],
    },
  },
  {
    slug: "ai-center",
    title: "AI Center",
    client: "Azerbaijan University of Languages",
    tier: "selected",
    era: "adu",
    kind: "Website · 3 languages",
    role: "Design and development",
    stack: ["Next.js", "Three.js", "GSAP", "TypeScript"],
    summary: "Official website of the Artificial Intelligence Center at Azerbaijan University of Languages, presenting the Center's software and research projects, grants and team in an interactive 3D environment.",
    highlights: [
      "Designed and developed the website independently, from concept to deployment.",
      "Built the interactive 3D scene with Three.js and the animated transitions with GSAP.",
      "Implemented multilingual content in Azerbaijani, English and Russian, with a dedicated page for each project of the Center.",
    ],
    links: [{ label: "Live", href: "https://artificial-intelligence-center-webs.vercel.app/" }],
    status: "live",
    shots: { d1: `${dir}/aic-d.webp` },
  },
  {
    slug: "ekspertiza",
    title: "Ekspertiza CRM",
    client: "Consumer Goods Expertise Center — State Antimonopoly Agency",
    tier: "selected",
    era: "safaroff",
    kind: "Case-management system · 2 portals",
    role: "Frontend development",
    stack: ["Next.js", "TypeScript", "Tailwind", "Axios"],
    summary: "Case-management system of the Consumer Goods Expertise Center, through which citizens submit expertise applications and staff process them in a multi-stage review workflow.",
    highlights: [
      "Developed the complete frontend architecture of the system in Next.js and TypeScript.",
      "Citizen portal: authentication with the SİMA e-signature, submission of applications with supporting documents, and status tracking.",
      "Staff portal: a role-based workflow in which each application is reviewed by finance, a coordinator, an expert and the chief expert before a response is issued.",
      "Integrated an extensive REST API through typed custom hooks and a centralised API map.",
    ],
    team: [
      LATIF,
      { name: "Dilarə Məmmədova", role: "Digital Product Designer" },
      { name: "Təhmin Babayev", role: "Senior Software Engineer" },
      { name: "Israfil Rahimbayli", role: "Project Manager" },
    ],
    links: [{ label: "Agency", href: "https://www.ekspertiza.az/az" }],
    status: "internal",
    shots: { mark: "/projects/v2/ekspertiza-logo.svg" },
  },
  {
    slug: "safaroff",
    title: "Safaroff",
    client: "Safaroff — digital product agency",
    tier: "selected",
    era: "safaroff",
    kind: "Corporate website · AI assistant",
    role: "Frontend development",
    stack: ["Laravel Blade", "JavaScript", "SCSS"],
    summary: "Corporate website of the Safaroff digital product agency, with an AI assistant that answers visitors' questions about the agency and directs them to relevant case studies.",
    highlights: [
      "Developed the frontend as reusable Laravel Blade components connected to routes and controller data.",
      "Designed and implemented the chat interface of the AI assistant and integrated it with the backend service.",
      "Implemented contextual navigation: when a project is mentioned in the conversation, the assistant opens its case-study page.",
    ],
    team: [LATIF, SANAN, MIKAYIL],
    links: [{ label: "Live", href: "https://safaroff.com/" }],
    status: "live",
    shots: shots("safaroff", "d1"),
  },
  {
    slug: "pdp",
    title: "Personal Data Protection",
    client: "Republic of Azerbaijan",
    tier: "selected",
    era: "safaroff",
    kind: "National portal",
    role: "Frontend development",
    stack: ["Laravel Blade", "JavaScript", "SCSS"],
    summary: "National portal on personal data protection of the Republic of Azerbaijan, informing citizens and organisations of their rights and obligations.",
    highlights: [
      "Implemented an extensive Figma design covering dozens of page templates.",
      "Delivered responsive layouts for desktop, tablet and mobile.",
      "Developed multi-step forms and interactive quizzes as reusable Blade components.",
    ],
    team: [LATIF, { name: "Murad Mirzəzadə", role: "UI/UX Designer" }, SANAN, MIKAYIL],
    links: [{ label: "Live", href: "https://pdp.az/" }],
    status: "live",
    shots: shots("pdp", "d1"),
  },

  // ───────────── contributions ─────────────
  {
    slug: "nca",
    title: "National Cybersecurity Agency",
    tier: "contribution",
    era: "safaroff",
    kind: "State website",
    role: "Joined mid-project",
    stack: ["Laravel Blade", "JavaScript", "SCSS"],
    summary: "New pages, responsive and UI fixes on a live state site.",
    team: [LATIF, ULDUZ],
    links: [{ label: "Live", href: "https://nca.az/" }],
    status: "live",
    shots: shots("nca", "d1"),
  },
  {
    slug: "mcgf",
    title: "Mortgage & Credit Guarantee Fund",
    tier: "contribution",
    era: "safaroff",
    kind: "State website",
    role: "Joined mid-project",
    stack: ["Laravel Blade", "JavaScript", "SCSS"],
    summary: "New pages and UI fixes.",
    team: [LATIF, ULDUZ],
    links: [{ label: "Live", href: "https://mcgf.gov.az/az" }],
    status: "live",
    shots: shots("mcgf", "d1"),
  },
  {
    slug: "unec",
    title: "UNEC",
    client: "Azerbaijan State University of Economics",
    tier: "contribution",
    era: "safaroff",
    kind: "University website",
    role: "Joined mid-project",
    stack: ["Laravel Blade", "JavaScript", "SCSS"],
    summary: "Many new pages, and a long list of UI bugs fixed.",
    team: [LATIF, ULDUZ],
    links: [{ label: "Live", href: "https://unec.edu.az/az" }],
    status: "live",
    shots: shots("unec", "d1"),
  },
  {
    slug: "marsoverseas",
    title: "Mars Overseas",
    tier: "contribution",
    era: "safaroff",
    kind: "Corporate website",
    role: "Joined mid-project",
    stack: ["Laravel Blade", "JavaScript", "SCSS"],
    summary: "New pages and UI fixes.",
    links: [{ label: "Live", href: "https://marsoverseas.az/en" }],
    status: "live",
    shots: shots("marsoverseas", "d1"),
  },

  // ───────────── archive (Proton) ─────────────
  ...([
    ["livementors", "LiveMentors", "Charity", "Fullstack", ["Next.js", "TypeScript", "Laravel"], "https://livementors-nextjs.vercel.app/az", ["d1"]],
    ["geoenergypro", "GeoEnergyPro", "Corporate", "Fullstack", ["Next.js", "TypeScript", "Laravel"], "https://geopro-design.vercel.app/", ["d1"]],
    ["sobsan", "Sobsan", "E-commerce", "Frontend", ["Next.js", "TypeScript", "Redux"], "https://sobsan-nextjs.vercel.app/az", ["d1"]],
    ["bmi", "BMI", "Institute", "Frontend", ["Next.js", "TypeScript", "Redux"], "https://bmi-nextjs-app.vercel.app/az", ["d1"]],
    ["dayaq", "Dayaq", "Charity", "Frontend", ["React", "SCSS"], "https://stom-dayaq-app.netlify.app/", ["d1"]],
    ["lucky", "Lucky", "E-commerce", "Frontend", ["React", "Redux", "SCSS"], "https://lucky-office-app.netlify.app/", ["d1"]],
    ["bashkent", "Bashkent", "Restaurant", "Frontend", ["React", "Redux", "SCSS"], "https://bashkent-app.netlify.app/", ["d1"]],
    ["meladora", "Meladora", "Corporate", "Frontend", ["React", "SCSS"], "https://meladora-app.netlify.app/", ["d1"]],
    ["mebello", "Mebello", "E-commerce", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://mebello.netlify.app/", ["d1"]],
    ["viona", "Viona", "E-commerce", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://viona-mebel.netlify.app/", ["d1"]],
    ["supertoys", "Supertoys", "E-commerce", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://supertoyss.netlify.app/", ["d1"]],
    ["inaye", "Inaye", "Charity", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://inaye-xeyriyye.netlify.app/", ["d1"]],
    ["geoenjenerik", "Geo Enjenerik", "Corporate", "Fullstack", ["Laravel", "JavaScript", "SCSS"], "https://www.geoenjenerik.com.tr/", ["d1"]],
    ["toba", "Toba", "E-commerce", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://tobaa.netlify.app/", ["d1"]],
    ["agrowest", "Agrowest", "Corporate", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://agrowest.vercel.app/", ["d1"]],
    ["aurum", "Aurum", "Corporate", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://aurumm.netlify.app/", ["d1"]],
    ["futureart", "FutureArt", "Corporate", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://futureart.netlify.app/", ["d1"]],
    ["rbe", "RBE Company", "One-page", "Frontend", ["HTML", "SCSS", "JavaScript"], "https://rbecompany.netlify.app/", ["d1"]],
    ["akc", "AKC Conference", "Conference", "Fullstack", ["Laravel", "JavaScript"], "http://conference.akc.az/", ["d1"]],
    ["sevgile", "Sevgile", "Charity", "Backend", ["Laravel"], "https://sevgiile.az/", ["d1"]],
    ["amal", "Amal", "Charity", "Backend", ["Laravel"], "https://amal.az/", ["d1"]],
    ["mlimport", "ML Import", "Corporate", "Fullstack", ["Laravel", "JavaScript"], "", ["d1"]],
    ["icx", "ICX ID", "Platform", "Fullstack", ["Laravel", "JavaScript"], "", ["d1"]],
    ["zefer", "Zəfər Conference", "Conference", "Fullstack", ["Laravel", "JavaScript"], "", ["d1"]],
  ] as const).map(([slug, title, kind, role, stack, href, parts]): WorkItem => ({
    slug,
    title,
    tier: "archive",
    era: "proton",
    kind,
    role,
    stack: [...stack],
    summary: `${kind} — ${role.toLowerCase()}.`,
    links: href ? [{ label: href.includes("netlify") || href.includes("vercel") ? "Staging" : "Live", href }] : [],
    status: !href ? "offline" : href.includes("netlify") || href.includes("vercel") ? "staging" : "live",
    // these use their older screenshots, under a new name so the image cache can't serve the previous file
    shots: LEGACY_SHOTS.has(slug) ? { d1: `${dir}/${slug}-legacy.webp` } : shots(slug, ...parts),
    note: slug === "geoenjenerik" ? "2 versions" : undefined,
  })),

  // ───────────── own tools ─────────────
  {
    slug: "pul-qabi",
    title: "Personal Wallet",
    tier: "tool",
    era: "own",
    kind: "Expense tracker",
    role: "Built for myself",
    stack: ["Next.js", "TypeScript"],
    summary: "Every manat I spend, logged daily by category — with monthly and yearly stats. Phone-first; I use it every day.",
    links: [{ label: "Live", href: "https://pul-qabi.vercel.app/" }],
    status: "live",
    shots: {},
  },
  {
    slug: "derslik",
    title: "English Textbook",
    tier: "tool",
    era: "own",
    kind: "Textbook",
    role: "Built for myself",
    stack: ["Next.js", "TypeScript"],
    summary: "The English course I wrote for myself: grammar, vocabulary and phrases, lesson by lesson.",
    links: [{ label: "Live", href: "https://ingilis-dili-derslik.vercel.app/" }],
    status: "live",
    shots: {},
  },
  {
    slug: "kitablar",
    title: "Sacred religions and books",
    tier: "tool",
    era: "own",
    kind: "Reader",
    role: "Built for myself",
    stack: ["Next.js", "TypeScript"],
    summary: "Complete Azerbaijani editions of the world's sacred books, typeset for calm reading.",
    links: [{ label: "Live", href: "https://muqeddes-dinler-kitablar.vercel.app/" }],
    status: "live",
    shots: {},
  },
];

export default WorkData;

export const byTier = (tier: WorkItem["tier"]) => WorkData.filter((w) => w.tier === tier);
