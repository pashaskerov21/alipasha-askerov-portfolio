/** Work variants on trial in /lab/work. Descriptions are shown on the comparison page. */
export const VARIANTS = [
  {
    key: "b",
    name: "Contact Sheet",
    images: true,
    desktop: "The captures as a photographer's contact sheet: one hero per project, monochrome with crop marks and HUD, turning to its own colour under the cursor. Selected work in symmetric rows (6 + 6, 4 + 4 + 4): ADU as its assistant between two screens, Ekspertiza as emblem + review chain. Own tools draw their own signal. Titles rise letter by letter on hover. Click any frame for its file.",
    mobile: "Frames stack in one column, the archive in two; a file opens as a bottom sheet.",
  },
] as const;

export type VariantKey = (typeof VARIANTS)[number]["key"];
