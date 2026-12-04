"use client";

import type { VariantKey } from "./_variants/meta";
import Work from "@/components/work/Work";

const WORKS: Record<VariantKey, React.ComponentType> = { b: Work };

/** Mounts one Work variant (client side, so the variants can share GSAP + hooks). */
export default function WorkLab({ v }: { v: VariantKey }) {
  const Work = WORKS[v];
  return <Work />;
}
