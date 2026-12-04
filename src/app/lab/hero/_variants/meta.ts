/** Hero variants on trial in /lab/hero. Descriptions are shown on the comparison page. */
export const VARIANTS = [
  {
    key: "e",
    name: "Chosen — Latent Archive (A + D)",
    desktop: "Atoms from the preloader condense into the name (A). Scrolling pins the hero while the name's points lift off one by one and arc onto a turning sphere — the archive, one bright point per project (D). Hover a unit to read it, drag to turn.",
    mobile: "Same story with ~5k points: name in the upper half; scrolling carries it into the sphere above the archive summary. Tap a unit, swipe sideways to turn.",
  },
  {
    key: "a",
    name: "Latent",
    desktop: "The name is a field of ~14k points that condenses out of the atoms the preloader scatters. The cursor parts the points; scrolling releases them back into the field.",
    mobile: "Same field, ~5k points, name in two lines in the upper half; a finger parts the points as it moves. Tagline and a 2×2 spec below.",
  },
  {
    key: "b",
    name: "Signal",
    desktop: "Pure type, no WebGL: the name fills the width, split by a live oscilloscope trace. A pulse sweeps the line and leaves it lit; the cursor disturbs the trace.",
    mobile: "Name still fills the width; the trace sits between the two lines. Tagline and spec stack below. The lightest option.",
  },
  {
    key: "c",
    name: "Two Systems",
    desktop: "The story as a diagram: a process-control loop (sensors → PLC → actuators) rearranges itself into a neural network, signals flowing through both. Auto-cycles; a 2018 / 2026 switch flips it.",
    mobile: "Diagram on top, name and the two-line story below; the line that matches the diagram lights up.",
  },
  {
    key: "d",
    name: "Archive",
    desktop: "The preloader's sphere stays as the hero, one bright point per project (41). Hover a point to read the unit; drag to turn the sphere. Idle, it inspects units on its own.",
    mobile: "Sphere in the top half, cycling through units; tap a point to read it, swipe sideways to turn. Name and spec below.",
  },
] as const;

export type VariantKey = (typeof VARIANTS)[number]["key"];
