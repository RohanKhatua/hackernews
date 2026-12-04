import type { MetadataRoute } from "next";
import { BLOCKED_BOT_USER_AGENTS } from "@/lib/bots";
import { getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();
  return {
    rules: [
      {
        userAgent: [...BLOCKED_BOT_USER_AGENTS],
        disallow: "/",
      },
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/admin",
          "/setup",
          "/auth/",
          "/recommended",
          "/search",
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
