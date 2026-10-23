import type { MetadataRoute } from "next"

import { SITE_URL } from "@/lib/metadata"

// Served at /robots.txt. The signed-in app and API aren't useful to crawlers.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/repositories", "/api/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
