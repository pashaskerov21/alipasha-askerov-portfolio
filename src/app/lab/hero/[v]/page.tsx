import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PersonalInformationData as info, ProjectData, SkillData } from "@/data";
import Stage from "../../_ui/Stage";
import Header from "@/components/header/Header";
import HeroLab from "../HeroLab";
import { VARIANTS, type VariantKey } from "../_variants/meta";
import type { HeroData } from "@/components/hero/intro";

export const metadata: Metadata = { title: "Lab — Hero", robots: { index: false } };

// lab route: a blocking render is fine, no streaming shell needed
export const instant = false;

export function generateStaticParams() {
  return VARIANTS.map((v) => ({ v: v.key }));
}

export default async function HeroVariantPage({ params }: PageProps<"/lab/hero/[v]">) {
  const { v } = await params;
  if (!VARIANTS.some((x) => x.key === v)) notFound();

  const [first, last] = info.author_name.split(" ");
  const now = info.experience[0];
  const data: HeroData = {
    first,
    last,
    role: now.position,
    unit: `${now.description}, AUL`,
    origin: info.education[0].field,
    stack: info.home.stack,
    tagline: ["Trained to automate machines.", "Now building systems that think."],
    projects: ProjectData.map((p) => ({ title: p.title, category: p.category })),
  };

  return (
    <Stage
      name={info.author_name}
      hero={
        <HeroLab
          v={v as VariantKey}
          data={data}
          boot={{ projects: ProjectData.length, skills: SkillData.length, roles: info.experience.length, titles: ProjectData.map((p) => p.title) }}
        />
      }
    >
      <Header
        name={info.author_name}
        cv={info.cv}
        socials={[
          { label: "GitHub", short: "GH", href: info.social.github },
          { label: "LinkedIn", short: "IN", href: info.social.linkedin },
          { label: "WhatsApp", short: "WA", href: info.social.whatsapp },
          { label: "Email", short: "@", href: `mailto:${info.social.mail}` },
        ]}
      />
    </Stage>
  );
}
