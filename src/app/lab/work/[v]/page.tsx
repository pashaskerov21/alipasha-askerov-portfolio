import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PersonalInformationData as info } from "@/data";
import Header from "@/components/header/Header";
import WorkLab from "../WorkLab";
import { VARIANTS, type VariantKey } from "../_variants/meta";
import s from "../worklab.module.css";
import FontLab from "@/components/fontlab/FontLab";
import { FONT_CLASSES, TITLE_FONTS, TEXT_FONTS, MONO_FONTS } from "@/components/fontlab/fonts";

export const metadata: Metadata = { title: "Lab — Work", robots: { index: false } };

// lab route: a blocking render is fine, no streaming shell needed
export const instant = false;

export function generateStaticParams() {
  return VARIANTS.map((v) => ({ v: v.key }));
}

export default async function WorkVariantPage({ params }: PageProps<"/lab/work/[v]">) {
  const { v } = await params;
  if (!VARIANTS.some((x) => x.key === v)) notFound();

  return (
    <FontLab classes={FONT_CLASSES} title={TITLE_FONTS} text={TEXT_FONTS} mono={MONO_FONTS}>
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
      <main>
        <WorkLab v={v as VariantKey} />
        <section id="pipeline" className={s.next}>
          <p>02 — Pipeline · next section</p>
        </section>
      </main>
    </FontLab>
  );
}
