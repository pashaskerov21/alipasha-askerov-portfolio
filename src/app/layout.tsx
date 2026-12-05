import type { Metadata, Viewport } from "next";
import { Chakra_Petch, Space_Grotesk, Geist_Mono } from "next/font/google";
import { PersonalInformationData as info } from "@/data";
import "./globals.css";

// latin-ext so Azerbaijani (ə, ş, ğ, ı, İ) renders in the face itself
const display = Chakra_Petch({ variable: "--font-display", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"] });
const sans = Space_Grotesk({ variable: "--font-sans", subsets: ["latin", "latin-ext"] });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin", "latin-ext"] });

const SITE = info.author_url;
// the keyword list in Information.ts repeats itself; keep each phrase once
const keywords = [...new Set(info.keywords.split(",").map((k) => k.trim()).filter(Boolean))];

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: info.title,
  description: info.description,
  keywords,
  authors: [{ name: info.author_name, url: SITE }],
  creator: info.author_name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "profile",
    url: "/",
    siteName: info.author_name,
    title: info.title,
    description: info.description,
    locale: "en_US",
    firstName: info.author_name.split(" ")[0],
    lastName: info.author_name.split(" ")[1],
  },
  twitter: { card: "summary_large_image", title: info.title, description: info.description },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
};

export const viewport: Viewport = { themeColor: "#0e0e0c", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
