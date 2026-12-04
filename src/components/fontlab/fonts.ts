import {
  Inter_Tight, Inter, Space_Grotesk, Syne, Unbounded, Archivo, Bricolage_Grotesque, Sora, Chakra_Petch,
  Schibsted_Grotesk, Geist, Manrope, Familjen_Grotesk, IBM_Plex_Sans, DM_Sans, Instrument_Sans, Hanken_Grotesk, Onest,
  JetBrains_Mono, IBM_Plex_Mono, Geist_Mono, Space_Mono, DM_Mono, Martian_Mono, Fira_Code, Azeret_Mono,
} from "next/font/google";

/**
 * Lab only: candidate typefaces for the site, switchable live on /lab/work.
 * latin-ext is loaded for every face so Azerbaijani (ə, ş, ğ, ı, İ) renders in the font itself.
 * Nothing is preloaded — the browser fetches a face only when it is picked.
 */
// next/font needs literal options in every call (no shared object, no spread)

const interTight = Inter_Tight({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-inter-tight" });
const inter = Inter({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-inter" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-space-grotesk" });
const syne = Syne({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-syne" });
const unbounded = Unbounded({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-unbounded" });
const archivo = Archivo({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-archivo" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-bricolage" });
const sora = Sora({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-sora" });
const chakra = Chakra_Petch({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", weight: ["400", "500", "600", "700"], variable: "--ff-chakra" });
const schibsted = Schibsted_Grotesk({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-schibsted" });
const geist = Geist({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-geist" });
const manrope = Manrope({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-manrope" });
const familjen = Familjen_Grotesk({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-familjen" });
const plexSans = IBM_Plex_Sans({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-plex-sans" });
const dmSans = DM_Sans({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-dm-sans" });
const instrument = Instrument_Sans({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-instrument" });
const hanken = Hanken_Grotesk({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-hanken" });
const onest = Onest({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-onest" });

const jetbrains = JetBrains_Mono({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-jetbrains" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", weight: ["400", "500"], variable: "--ff-plex-mono" });
const geistMono = Geist_Mono({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-geist-mono" });
const spaceMono = Space_Mono({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", weight: ["400", "700"], variable: "--ff-space-mono" });
const dmMono = DM_Mono({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", weight: ["400", "500"], variable: "--ff-dm-mono" });
const martian = Martian_Mono({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-martian" });
const fira = Fira_Code({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-fira" });
const azeret = Azeret_Mono({ subsets: ["latin", "latin-ext"], preload: false, display: "swap", variable: "--ff-azeret" });

/** Every face's CSS variable class, to put on the lab wrapper. */
export const FONT_CLASSES = [
  interTight, inter, spaceGrotesk, syne, unbounded, archivo, bricolage, sora, chakra, schibsted, geist, manrope, familjen,
  plexSans, dmSans, instrument, hanken, onest, jetbrains, plexMono, geistMono, spaceMono, dmMono, martian, fira, azeret,
].map((f) => f.variable).join(" ");

/** A choice: its CSS variable, and (for titles) how much of the house's tight tracking it takes — wide faces need less. */
export type FontOption = { id: string; label: string; v: string; track?: number };

export const TITLE_FONTS: FontOption[] = [
  { id: "inter-tight", label: "Inter Tight", v: "--ff-inter-tight", track: 1 },
  { id: "space-grotesk", label: "Space Grotesk", v: "--ff-space-grotesk", track: 0.7 },
  { id: "syne", label: "Syne", v: "--ff-syne", track: 0.5 },
  { id: "unbounded", label: "Unbounded", v: "--ff-unbounded", track: 0.3 },
  { id: "archivo", label: "Archivo", v: "--ff-archivo", track: 0.8 },
  { id: "bricolage", label: "Bricolage Grotesque", v: "--ff-bricolage", track: 0.8 },
  { id: "sora", label: "Sora", v: "--ff-sora", track: 0.6 },
  { id: "chakra", label: "Chakra Petch", v: "--ff-chakra", track: 0.4 },
  { id: "schibsted", label: "Schibsted Grotesk", v: "--ff-schibsted", track: 0.8 },
  { id: "geist", label: "Geist", v: "--ff-geist", track: 0.8 },
  { id: "manrope", label: "Manrope", v: "--ff-manrope", track: 0.7 },
  { id: "familjen", label: "Familjen Grotesk", v: "--ff-familjen", track: 0.7 },
];

export const TEXT_FONTS: FontOption[] = [
  { id: "inter-tight", label: "Inter Tight", v: "--ff-inter-tight" },
  { id: "inter", label: "Inter", v: "--ff-inter" },
  { id: "geist", label: "Geist", v: "--ff-geist" },
  { id: "plex-sans", label: "IBM Plex Sans", v: "--ff-plex-sans" },
  { id: "dm-sans", label: "DM Sans", v: "--ff-dm-sans" },
  { id: "manrope", label: "Manrope", v: "--ff-manrope" },
  { id: "instrument", label: "Instrument Sans", v: "--ff-instrument" },
  { id: "hanken", label: "Hanken Grotesk", v: "--ff-hanken" },
  { id: "onest", label: "Onest", v: "--ff-onest" },
  { id: "space-grotesk", label: "Space Grotesk", v: "--ff-space-grotesk" },
];

export const MONO_FONTS: FontOption[] = [
  { id: "jetbrains", label: "JetBrains Mono", v: "--ff-jetbrains" },
  { id: "plex-mono", label: "IBM Plex Mono", v: "--ff-plex-mono" },
  { id: "geist-mono", label: "Geist Mono", v: "--ff-geist-mono" },
  { id: "space-mono", label: "Space Mono", v: "--ff-space-mono" },
  { id: "dm-mono", label: "DM Mono", v: "--ff-dm-mono" },
  { id: "martian", label: "Martian Mono", v: "--ff-martian" },
  { id: "fira", label: "Fira Code", v: "--ff-fira" },
  { id: "azeret", label: "Azeret Mono", v: "--ff-azeret" },
];
