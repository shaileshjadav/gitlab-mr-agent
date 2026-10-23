import type { MetadataRoute } from "next";

// Served at /sitemap.xml. Only the public pages are listed: every other route needs a GitLab sign-in.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://www.codeorin.si/",
      lastModified: "2026-10-23T06:37:14+00:00",
      priority: 1,
    },
    {
      url: "https://www.codeorin.si/contact",
      lastModified: "2026-10-23T00:00:00+00:00",
      priority: 0.5,
    },
    {
      url: "https://www.codeorin.si/privacy",
      lastModified: "2026-10-23T00:00:00+00:00",
      priority: 0.3,
    },
  ];
}
