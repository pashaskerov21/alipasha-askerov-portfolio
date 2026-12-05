import type { MetadataRoute } from "next";
import { PersonalInformationData as info } from "@/data";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${info.author_url}/sitemap.xml`,
    host: info.author_url,
  };
}
