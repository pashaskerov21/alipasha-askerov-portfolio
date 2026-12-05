import type { Metadata, Viewport } from "next";
import Range from "@/components/range/Range";

export const metadata: Metadata = {
  title: "Range — Playground · Alipasha Askerov",
  description: "A firing range drawn in particles with three.js: pop-up steel near and far, head and body scored apart, chase the high score.",
  alternates: { canonical: "/playground" },
  // not linked from the site yet: kept out of search until it is
  robots: { index: false, follow: false },
};

// a phone held sideways: the range runs under the notch too (the controls keep to the safe area)
export const viewport: Viewport = { themeColor: "#0e0e0c", colorScheme: "dark", viewportFit: "cover" };

/** Playground 01 — Range. Its own page: the three.js code loads only here. */
export default function Playground() {
  return <Range />;
}
