import { PersonalInformationData as info, SkillData, WorkData } from "@/data";
import FontLab from "@/components/fontlab/FontLab";
import { FONT_CLASSES, TITLE_FONTS, TEXT_FONTS, MONO_FONTS } from "@/components/fontlab/fonts";
import Header from "@/components/header/Header";
import { NAV } from "@/components/header/data";
import Opening from "@/components/site/Opening";
import SmoothScroll from "@/components/site/SmoothScroll";
import Scrollbar from "@/components/site/Scrollbar";
import Cursor from "@/components/site/Cursor";
import Work from "@/components/work/Work";
import Pending from "@/components/site/Pending";
import type { HeroData } from "@/components/hero/intro";

/**
 * The site, section by section as they are chosen in /lab:
 * 00 boot → 02 hero (#index) → 03 work (#work), then stand-ins for the sections still in design.
 * The font panel stays on while the typefaces are being chosen.
 */
export default function Home() {
  const [first, last] = info.author_name.split(" ");
  const now = info.experience[0];
  // the hero's sphere and the boot both count the same curated record the Work section shows
  const hero: HeroData = {
    first,
    last,
    role: now.position,
    unit: `${now.description}, AUL`,
    origin: info.education[0].field,
    stack: info.home.stack,
    tagline: ["Trained to automate machines.", "Now building systems that think."],
    projects: WorkData.map((w) => ({ title: w.title, category: w.kind })),
  };

  return (
    <FontLab classes={FONT_CLASSES} title={TITLE_FONTS} text={TEXT_FONTS} mono={MONO_FONTS}>
      <SmoothScroll />
      <Scrollbar />
      <Cursor />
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
        <Opening
          hero={hero}
          boot={{ projects: WorkData.length, skills: SkillData.length, roles: info.experience.length, titles: WorkData.map((w) => w.title) }}
        />
        <Work />
        {NAV.filter((n) => n.id !== "work").map((n) => <Pending key={n.id} item={n} />)}
      </main>
    </FontLab>
  );
}
