import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PersonalInformationData as info } from "@/data";
import Stage from "../_shared/Stage";
import type { HeaderProps } from "@/components/header/data";
import { VARIANTS, type VariantKey } from "../_variants/meta";
import Telemetry from "../_variants/Telemetry";
import Viewfinder from "../_variants/Viewfinder";
import Dock from "../_variants/Dock";
import Tuner from "../_variants/Tuner";
import Header from "@/components/header/Header";

const HEADERS: Record<VariantKey, React.ComponentType<HeaderProps>> = { x: Header, a: Telemetry, b: Viewfinder, c: Dock, d: Tuner };

export const metadata: Metadata = { title: "Lab — Header", robots: { index: false } };

// lab route: a blocking render is fine, no streaming shell needed
export const instant = false;

export function generateStaticParams() {
  return VARIANTS.map((v) => ({ v: v.key }));
}

export default async function HeaderVariantPage({ params }: PageProps<"/lab/header/[v]">) {
  const { v } = await params;
  const Chosen = HEADERS[v as VariantKey];
  if (!Chosen) notFound();

  const props: HeaderProps = {
    name: info.author_name,
    cv: info.cv,
    socials: [
      { label: "GitHub", short: "GH", href: info.social.github },
      { label: "LinkedIn", short: "IN", href: info.social.linkedin },
      { label: "WhatsApp", short: "WA", href: info.social.whatsapp },
      { label: "Email", short: "@", href: `mailto:${info.social.mail}` },
    ],
  };

  return (
    <Stage name={info.author_name}>
      <Chosen {...props} />
    </Stage>
  );
}
