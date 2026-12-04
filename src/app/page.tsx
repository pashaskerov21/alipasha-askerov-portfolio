import Link from "next/link";
import { PersonalInformationData as info, ProjectData, SkillData } from "@/data";

// Temporary placeholder while sections are designed in /lab.
export default function Home() {
  return (
    <main style={{ padding: 28, fontFamily: "var(--font-mono)", fontSize: 12, lineHeight: 2 }}>
      <p style={{ color: "var(--signal)" }}>● SYSTEM / SIGNAL — v2 scaffold</p>
      <p>{info.author_name}</p>
      <p style={{ color: "var(--dim)" }}>
        {ProjectData.length} projects · {SkillData.length} skills · {info.experience.length} roles
      </p>
      <p style={{ marginTop: 24 }}>
        <Link href="/lab/boot" style={{ borderBottom: "1px solid var(--signal)" }}>
          Lab → 00 Boot / Preloader
        </Link>
      </p>
      <p>
        <Link href="/lab/header" style={{ borderBottom: "1px solid var(--signal)" }}>
          Lab → 01 HUD / Header
        </Link>
      </p>
      <p>
        <Link href="/lab/hero" style={{ borderBottom: "1px solid var(--signal)" }}>
          Lab → 02 Hero
        </Link>
      </p>
    </main>
  );
}
