import type { MetadataRoute } from "next";
import { PersonalInformationData as info } from "@/data";

/** One page: the site is a single scroll. No lastModified, so the file stays static. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: info.author_url, changeFrequency: "monthly", priority: 1, images: [`${info.author_url}/personal/portrait.webp`] }];
}
