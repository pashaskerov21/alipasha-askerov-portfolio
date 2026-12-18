import Info from "@/data/Information";

/**
 * 04 About — the copy and facts every About variant reads. Nothing here is counted (no years,
 * no project totals), so it stays true as the record grows.
 */
const now = Info.experience[0];
const [bsc, msc] = Info.education;

export const NAME = Info.author_name;
export const [FIRST, LAST] = NAME.split(" ");

/** The studio portrait. */
export const PORTRAIT = {
  photo: "/personal/portrait.webp",
  w: 1000,
  h: 1200,
  alt: `${NAME}, portrait`,
};

export const LEAD = "Trained to automate machines. Now building systems that think.";

export const BIO = [
  `Software engineer building scalable, maintainable systems across web, mobile and AI. I work through the whole stack with Next.js, React Native, Laravel, Node.js and TypeScript, and bring language models into production apps.`,
  `I came to software from process automation engineering, and I still think in systems: clean architecture, reusable parts, and a product carried from its first design to the server it runs on.`,
];

/** One long sentence for the type-only variants; words in `KEYWORDS` are set in signal orange. */
export const MANIFESTO = `I trained to automate machines. Now I build systems that think: web and mobile products with AI in the loop. I care about clean architecture, reusable parts and the quiet work of shipping, from the first sketch of the system to the server it runs on.`;
export const KEYWORDS = ["automate", "machines.", "systems", "think:", "AI", "clean", "architecture,", "shipping,"];

export const FACTS: { k: string; v: string }[] = [
  { k: "Role", v: now.position },
  { k: "Unit", v: `${now.description}, AUL` },
  { k: "Base", v: Info.home.location },
  { k: "Trained as", v: "Process automation engineer" },
  { k: "Education", v: `${bsc.degree.replace(" Degree", "")} & ${msc.degree.replace(" Degree", "")}, ${bsc.univercity}` },
  { k: "Path", v: [...Info.experience].reverse().map((e) => e.company.replace(" MMC", "").replace(" Agency", "").replace("Azerbaijan University of Languages", "AUL AI CENTER")).join(" → ") },
  { k: "Status", v: "Open to freelance & full-time" },
];

export const PRINCIPLES: { t: string; d: string }[] = [
  { t: "Clean architecture", d: "Structure first, so the next feature is cheap to add." },
  { t: "Reusable systems", d: "Components and patterns that outlive the project they were made for." },
  { t: "Design to deploy", d: "From the system design and the code to the server it runs on." },
];

export const LINKS: { label: string; short: string; href: string }[] = [
  { label: "GitHub", short: "GH", href: Info.social.github },
  { label: "LinkedIn", short: "IN", href: Info.social.linkedin },
  { label: "WhatsApp", short: "WA", href: Info.social.whatsapp },
  { label: "Email", short: "@", href: `mailto:${Info.social.mail}` },
];
export const CV = Info.cv;
