import type { MetadataRoute } from "next";
import { BASE_URL } from "@/lib/seo";

// The "Last updated" date the original pages display; newer pages carry their own.
// A build time would claim every page changed on every deploy.
const ARTICLE_UPDATED = "2026-07-25";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes: { path: string; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"]; priority: number; lastModified?: string }[] = [
    { path: "/", changeFrequency: "weekly", priority: 1 },
    { path: "/big-o-calculator", changeFrequency: "monthly", priority: 0.9 },
    { path: "/about", changeFrequency: "monthly", priority: 0.7 },
    { path: "/complexity-cheatsheet", changeFrequency: "monthly", priority: 0.8, lastModified: ARTICLE_UPDATED },
    { path: "/guides/how-to-analyze-time-complexity", changeFrequency: "monthly", priority: 0.8, lastModified: ARTICLE_UPDATED },
    { path: "/algorithms/binary-search", changeFrequency: "monthly", priority: 0.7, lastModified: ARTICLE_UPDATED },
    { path: "/algorithms/merge-sort", changeFrequency: "monthly", priority: 0.7, lastModified: ARTICLE_UPDATED },
    { path: "/algorithms/quicksort", changeFrequency: "monthly", priority: 0.7, lastModified: ARTICLE_UPDATED },
    { path: "/guides/space-complexity-explained", changeFrequency: "monthly", priority: 0.8, lastModified: ARTICLE_UPDATED },
    { path: "/guides/big-o-vs-big-theta-vs-big-omega", changeFrequency: "monthly", priority: 0.8, lastModified: ARTICLE_UPDATED },
    { path: "/guides/nested-loops-time-complexity", changeFrequency: "monthly", priority: 0.8, lastModified: "2026-12-24" },
    { path: "/guides/recursive-function-time-complexity", changeFrequency: "monthly", priority: 0.8, lastModified: "2026-12-24" },
    { path: "/algorithms/python-sort", changeFrequency: "monthly", priority: 0.7, lastModified: "2026-12-24" },
    { path: "/algorithms/bfs-and-dfs", changeFrequency: "monthly", priority: 0.7, lastModified: "2026-12-24" },
    { path: "/faq", changeFrequency: "monthly", priority: 0.7, lastModified: ARTICLE_UPDATED },
    { path: "/changelog", changeFrequency: "weekly", priority: 0.4 },
    { path: "/privacy", changeFrequency: "yearly", priority: 0.3 },
    { path: "/terms", changeFrequency: "yearly", priority: 0.3 },
  ];

  return routes.map((route) => ({
    url: `${BASE_URL}${route.path}`,
    lastModified: route.lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
