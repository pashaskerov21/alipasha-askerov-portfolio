/** A drawn icon for each of the own tools (line art on a 48 grid, in the signal colour; the range's ring turns). */
const ICONS: Record<string, React.ReactNode> = {
  // a wallet with a rising bar chart inside
  "pul-qabi": (
    <>
      <rect x="6" y="13" width="36" height="26" rx="3" />
      <path d="M6 19h36M30 13l5-6 3 2" />
      <rect x="29" y="25" width="13" height="8" rx="2" />
      <circle cx="34" cy="29" r="1.2" />
      <path d="M12 33v-4M17 33v-7M22 33v-10" />
    </>
  ),
  // an open book with an A
  derslik: (
    <>
      <path d="M24 11c-4-3-10-4-17-3v29c7-1 13 0 17 3 4-3 10-4 17-3V8c-7-1-13 0-17 3z" />
      <path d="M24 11v29M12 16h8M12 21h8M12 26h5M29 16h7M29 21h7" />
      <path d="M30 31l3-6 3 6M31 29.4h4" />
    </>
  ),
  // a shelf of books, light above them
  kitablar: (
    <>
      <rect x="7" y="16" width="8" height="26" rx="1" />
      <rect x="17" y="10" width="8" height="32" rx="1" />
      <rect x="27" y="18" width="8" height="24" rx="1" />
      <path d="M38 42l-3-22 6-1 4 22z" />
      <path d="M10 22h2M10 36h2M20 16h2M20 36h2M30 24h2M30 36h2" />
      <path d="M24 4v3M17 6l1.5 2.5M31 6l-1.5 2.5" />
    </>
  ),
  // a scope reticle with a plate in the middle, and a ring of ticks
  poligon: (
    <>
      <circle cx="24" cy="24" r="17" />
      <path d="M24 3v12M24 33v12M3 24h12M33 24h12" />
      <rect x="19" y="19" width="10" height="10" rx="1.5" />
      <circle cx="24" cy="24" r="1.6" fill="currentColor" />
      <path d="M11 12l3 3M37 12l-3 3" />
    </>
  ),
};

const FALLBACK = (
  <>
    <rect x="8" y="8" width="32" height="32" rx="3" />
    <path d="M8 18h32M18 18v22" />
  </>
);

export default function ToolIcon({ slug, className, ring }: { slug: string; className?: string; ring?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {ICONS[slug] ?? FALLBACK}
      {/* the range's ring of ticks turns slowly (its class comes from the card's stylesheet) */}
      {slug === "poligon" && <circle cx="24" cy="24" r="21" strokeDasharray="1 5" strokeWidth="1" className={ring} />}
    </svg>
  );
}
