/** Navigation data shared by the header variants and the stand-in page. */
export type NavItem = { id: string; n: string; label: string };

/** Site sections, in page order. `index` is the hero. */
export const NAV: NavItem[] = [
  { id: "work", n: "01", label: "Work" },
  { id: "pipeline", n: "02", label: "Pipeline" },
  { id: "stack", n: "03", label: "Stack" },
  { id: "about", n: "04", label: "About" },
  { id: "contact", n: "05", label: "Contact" },
];
export const ALL: NavItem[] = [{ id: "index", n: "00", label: "Index" }, ...NAV];

export type HeaderProps = {
  name: string;
  cv: string;
  socials: { label: string; short: string; href: string }[];
};

export const pad3 = (n: number) => String(Math.round(n)).padStart(3, "0");
