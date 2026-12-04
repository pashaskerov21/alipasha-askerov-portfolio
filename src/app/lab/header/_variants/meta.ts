/** Header variants on trial in /lab/header. Descriptions are shown on the comparison page. */
export const VARIANTS = [
  {
    key: "x",
    name: "Chosen — A + C menu",
    desktop: "A — Telemetry bar, as chosen. Lives in src/components/header.",
    mobile: "A's compact bar; the menu is C's pipeline (square nodes), unfolding down from the bar.",
  },
  {
    key: "a",
    name: "Telemetry",
    desktop: "Control-room bar split into instrument cells: index, sections, Baku clock, status. Scroll progress runs along its bottom edge; labels decode on hover.",
    mobile: "Sheet drops from the bar; each row draws its line, then the label rises. Live readout (time, position, scroll %) and socials below.",
  },
  {
    key: "b",
    name: "Viewfinder",
    desktop: "No bar at all. The HUD lives in the four corners like a camera viewfinder: name, sections in [brackets], coordinates + clock, section counter.",
    mobile: "Menu opens as an iris from the button, with a crosshair and a slowly turning reticle around a centred index.",
  },
  {
    key: "c",
    name: "Dock",
    desktop: "A compact floating instrument. Past the hero it folds the links away into a “now” readout of the current section; hover unfolds it.",
    mobile: "Dock sits at the bottom, in thumb reach. It unfolds upward into the site as a pipeline: passed, now, upcoming — plus Email / CV / GitHub.",
  },
  {
    key: "d",
    name: "Tuner",
    desktop: "A rail on the left marked like a radio dial. Sections sit where they really start on the page; an orange needle follows the scroll.",
    mobile: "The menu is the dial: drag the needle with your thumb, sections light up as you pass them, release to go there (or just tap one).",
  },
] as const;

export type VariantKey = (typeof VARIANTS)[number]["key"];
