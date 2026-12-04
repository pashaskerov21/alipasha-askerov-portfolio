import type { Metadata } from "next";
import { PersonalInformationData as info, ProjectData, SkillData } from "@/data";
import BootLab from "./BootLab";

export const metadata: Metadata = { title: "Lab — Boot / Preloader", robots: { index: false } };

export default function BootLabPage() {
  return (
    <BootLab
      name={info.author_name}
      data={{
        projects: ProjectData.length,
        skills: SkillData.length,
        roles: info.experience.length,
        titles: ProjectData.map((p) => p.title),
      }}
    />
  );
}
