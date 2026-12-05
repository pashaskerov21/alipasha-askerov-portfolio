import { PersonalInformationData as info, WorkData } from "@/data";
import Header from "@/components/header/Header";
import Opening from "@/components/site/Opening";
import SmoothScroll from "@/components/site/SmoothScroll";
import Scrollbar from "@/components/site/Scrollbar";
import Cursor from "@/components/site/Cursor";
import Work from "@/components/work/Work";
import Pipeline from "@/components/pipeline/Pipeline";
import { STATIONS } from "@/components/pipeline/data";
import Stack from "@/components/stack/Stack";
import About from "@/components/about/About";
import Contact from "@/components/contact/Contact";
import type { HeroData } from "@/components/hero/intro";

/** Work items left out of the hero sphere (still listed in the Work section). */
const INTRO_HIDDEN = new Set(["inaye", "sevgile", "amal", "zefer", "rbe", "akc", "dayaq", "sobsan", "bashkent", "supertoys", "toba"]);

/**
 * The site, section by section:
 * 00 boot → 02 hero (#index) → 03 work (#work) → 04 pipeline (#pipeline) → 05 stack (#stack) → 06 about (#about) → 07 contact (#contact, with the footer).
 */
export default function Home() {
  const [first, last] = info.author_name.split(" ");
  const now = info.experience[0];
  // the hero's sphere draws from the Work record, minus a few small archive pieces kept out of the intro
  const intro = WorkData.filter((w) => !INTRO_HIDDEN.has(w.slug));
  const hero: HeroData = {
    first,
    last,
    role: now.position,
    unit: `${now.description}, AUL`,
    origin: info.education[0].field,
    stack: info.home.stack,
    tagline: ["Trained to automate machines.", "Now building systems that think."],
    projects: intro.map((w) => ({ title: w.title, category: w.kind, slug: w.slug })),
  };

  // structured data: who the site is about, for search engines (rendered once, server side)
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: info.author_name,
    url: info.author_url,
    image: `${info.author_url}/personal/portrait.webp`,
    jobTitle: now.position,
    worksFor: { "@type": "Organization", name: now.company },
    alumniOf: { "@type": "CollegeOrUniversity", name: info.education[0].univercity },
    address: { "@type": "PostalAddress", addressLocality: "Baku", addressCountry: "AZ" },
    knowsAbout: ["Next.js", "React", "React Native", "TypeScript", "Laravel", "Node.js", "AI integration"],
    sameAs: [info.social.github, info.social.linkedin],
  };

  return (
    <>
      {/* "<" escaped so the JSON can never close the script tag */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(person).replace(/</g, "\\u003c") }} />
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
          boot={{ stations: STATIONS.map((st) => ({ code: st.code, period: st.period, title: st.title, from: st.from, live: st.status === "live" })) }}
        />
        <Work />
        <Pipeline />
        <Stack />
        <About />
        <Contact />
      </main>
    </>
  );
}
