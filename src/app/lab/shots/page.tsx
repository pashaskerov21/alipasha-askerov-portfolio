/* eslint-disable @next/next/no-img-element -- raw review captures, shown as-is */
import type { Metadata } from "next";
import s from "./shots.module.css";

export const metadata: Metadata = { title: "Lab — Project captures", robots: { index: false } };

const RAW = "/projects/v2/shots";

type Shot = { slug: string; name: string; url?: string; note?: string; mobileOnly?: boolean };

const GROUPS: { title: string; note: string; items: Shot[] }[] = [
  {
    title: "A — Selected",
    note: "Case-study projects. ADU and Ekspertiza use the images you supplied; the rest are fresh captures.",
    items: [
      { slug: "aic", name: "AI Center website", url: "artificial-intelligence-center-webs.vercel.app" },
      { slug: "safaroff", name: "Safaroff", url: "safaroff.com" },
      { slug: "pdp", name: "Personal Data Protection", url: "pdp.az" },
    ],
  },
  {
    title: "B — Contributions",
    note: "Joined mid-project. Home pages.",
    items: [
      { slug: "nca", name: "NCA", url: "nca.az" },
      { slug: "mcgf", name: "MCGF", url: "mcgf.gov.az" },
      { slug: "unec", name: "UNEC", url: "unec.edu.az" },
      { slug: "marsoverseas", name: "Mars Overseas", url: "marsoverseas.az" },
    ],
  },
  {
    title: "C — Archive (Proton)",
    note: "Staging builds. In the archive list these appear only as a hover preview.",
    items: [
      { slug: "livementors", name: "LiveMentors" }, { slug: "geoenergypro", name: "GeoEnergyPro" },
      { slug: "sobsan", name: "Sobsan" }, { slug: "bmi", name: "BMI" }, { slug: "dayaq", name: "Dayaq" },
      { slug: "lucky", name: "Lucky" }, { slug: "bashkent", name: "Bashkent" }, { slug: "meladora", name: "Meladora" },
      { slug: "toba", name: "Toba" }, { slug: "agrowest", name: "Agrowest" }, { slug: "mebello", name: "Mebello" },
      { slug: "viona", name: "Viona" }, { slug: "aurum", name: "Aurum" }, { slug: "futureart", name: "FutureArt" },
      { slug: "supertoys", name: "Supertoys" }, { slug: "inaye", name: "Inaye" }, { slug: "rbe", name: "RBE Company" },
      { slug: "geoenjenerik", name: "Geo Enjenerik" }, { slug: "akc", name: "AKC Conference" },
      { slug: "sevgile", name: "Sevgile (backend)" }, { slug: "amal", name: "Amal (backend)" }, { slug: "mlimport", name: "ML Import" },
    ],
  },
  {
    title: "D — Own tools",
    note: "Built for personal use.",
    items: [
      { slug: "pulqabi", name: "Pul Qabı", mobileOnly: true },
      { slug: "derslik", name: "English textbook" },
      { slug: "kitablar", name: "Holy books" },
    ],
  },
];

const ADU = ["chat", "support-1", "support-2", "notebook", "flashcards", "quiz", "audio", "map"];

export default function ShotsPage() {
  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.mono}><span className={s.signal}>●</span> Lab — 03 Work · raw captures</p>
        <h1 className={s.h1}>Every live project, captured the same way.</h1>
        <p className={s.note}>
          Desktop 1440×900 (hero, then one screen down) and phone 390×844 @2x. Untreated: the monochrome / HUD treatment comes with the Work variants.
          A missing frame means the site failed to load.
        </p>
      </header>

      <section className={s.group}>
        <h2 className={s.h2}>A — Selected · supplied images</h2>
        <div className={s.row}>
          <figure className={s.fig}>
            <img src="/projects/ekspertiza.webp" alt="Ekspertiza citizen portal login" className={s.desk} />
            <figcaption>Ekspertiza CRM — citizen portal login (your image)</figcaption>
          </figure>
        </div>
        <div className={s.phones}>
          {ADU.map((n) => (
            <figure key={n} className={s.fig}>
              <img src={`/projects/adu-ai-advisor/screens/${n}.jpg`} alt={`ADU AI Advisor — ${n}`} className={s.phone} />
              <figcaption>ADU — {n}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      {GROUPS.map((g) => (
        <section key={g.title} className={s.group}>
          <h2 className={s.h2}>{g.title}</h2>
          <p className={s.note}>{g.note}</p>
          {g.items.map((it) => (
            <div key={it.slug} className={s.item}>
              <p className={s.mono}>{it.name}{it.url && <span className={s.dim}> · {it.url}</span>}</p>
              <div className={s.row}>
                {!it.mobileOnly && <img src={`${RAW}/${it.slug}-d1.webp`} alt={`${it.name} — desktop hero`} className={s.desk} loading="lazy" />}
                {!it.mobileOnly && <img src={`${RAW}/${it.slug}-d2.webp`} alt={`${it.name} — desktop, one screen down`} className={s.desk} loading="lazy" />}
                <img src={`${RAW}/${it.slug}-m1.webp`} alt={`${it.name} — phone`} className={s.phone} loading="lazy" />
              </div>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
