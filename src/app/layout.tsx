import type { Metadata } from "next";
import { Chakra_Petch, Space_Grotesk, Geist_Mono } from "next/font/google";
import { PersonalInformationData as info } from "@/data";
import "./globals.css";

// latin-ext so Azerbaijani (ə, ş, ğ, ı, İ) renders in the face itself
const display = Chakra_Petch({ variable: "--font-display", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"] });
const sans = Space_Grotesk({ variable: "--font-sans", subsets: ["latin", "latin-ext"] });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: info.title,
  description: info.description,
  authors: [{ name: info.author_name, url: info.author_url }],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
