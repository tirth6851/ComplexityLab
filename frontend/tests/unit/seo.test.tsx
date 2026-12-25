import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Metadata } from "next";
import sitemap from "@/app/sitemap";
import Home, { metadata as home } from "@/app/page";
import About from "@/app/about/page";
import { metadata as calculator } from "@/app/big-o-calculator/page";
import { metadata as changelog } from "@/app/changelog/page";
import { metadata as faq } from "@/app/faq/page";
import CheatSheet, { metadata as cheatsheet } from "@/app/complexity-cheatsheet/page";
import Notation, { metadata as notation } from "@/app/guides/big-o-vs-big-theta-vs-big-omega/page";
import Analyze, { metadata as analyze } from "@/app/guides/how-to-analyze-time-complexity/page";
import Space, { metadata as space } from "@/app/guides/space-complexity-explained/page";
import BinarySearch, { metadata as binarySearch } from "@/app/algorithms/binary-search/page";
import MergeSort, { metadata as mergeSort } from "@/app/algorithms/merge-sort/page";
import Quicksort, { metadata as quicksort } from "@/app/algorithms/quicksort/page";
import NestedLoops, { metadata as nestedLoops } from "@/app/guides/nested-loops-time-complexity/page";
import Recursion, { metadata as recursion } from "@/app/guides/recursive-function-time-complexity/page";
import PythonSort, { metadata as pythonSort } from "@/app/algorithms/python-sort/page";
import BfsDfs, { metadata as bfsDfs } from "@/app/algorithms/bfs-and-dfs/page";
import { BASE_URL, OG_IMAGE, toJsonLd } from "@/lib/seo";

vi.mock("@/components/ui/hero-section-nexus", () => ({ HeroSectionNexus: () => null }));
vi.mock("@/components/marketing/site-search", () => ({ SiteSearchTrigger: () => null }));

afterEach(cleanup);

const articles = [
  [CheatSheet, cheatsheet],
  [Notation, notation],
  [Analyze, analyze],
  [Space, space],
  [BinarySearch, binarySearch],
  [MergeSort, mergeSort],
  [Quicksort, quicksort],
  [NestedLoops, nestedLoops],
  [Recursion, recursion],
  [PythonSort, pythonSort],
  [BfsDfs, bfsDfs],
] as const;

const jsonLd = (container: HTMLElement) =>
  JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);

const canonical = (metadata: Metadata) => String(metadata.alternates?.canonical);

describe("structured data", () => {
  it("describes the site and organization on the home page", () => {
    const graph = jsonLd(render(<Home />).container)["@graph"];
    expect(graph.map((node: { "@type": string }) => node["@type"])).toEqual(["WebSite", "Organization"]);
    expect(graph[1].logo).toBe(`${BASE_URL}/brand/icon.svg`);
  });

  it.each(articles)("marks article %# as a TechArticle at its canonical URL", (Page, metadata) => {
    const data = jsonLd(render(<Page />).container);
    expect(data["@type"]).toBe("TechArticle");
    expect(data.url).toBe(`${BASE_URL}${canonical(metadata)}`);
    expect(data.headline).toBeTruthy();
    expect(data.description).toBeTruthy();
    expect(data.publisher.name).toBe("ComplexityLab");
    expect(data).not.toHaveProperty("author");
  });

  it("adds none to a content page that is not an article", () => {
    expect(render(<About />).container.querySelector('script[type="application/ld+json"]')).toBeNull();
  });

  it("cannot break out of the script tag", () => {
    const out = toJsonLd({ a: "</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ a: "</script>" });
  });
});

describe("social image", () => {
  const all = [home, calculator, changelog, faq, ...articles.map(([, metadata]) => metadata)];

  it.each(all)("is listed by every page that overrides openGraph (%#)", (metadata) => {
    expect(metadata.openGraph?.images).toEqual([OG_IMAGE]);
  });
});

describe("sitemap", () => {
  const entries = sitemap();
  const dated = [faq, ...articles.map(([, metadata]) => metadata)];

  it("dates only the pages that state when they were updated", () => {
    const expected = new Map(
      dated.map((metadata) => [
        `${BASE_URL}${canonical(metadata)}`,
        (metadata.openGraph as { modifiedTime: string }).modifiedTime,
      ]),
    );
    for (const entry of entries) expect(entry.lastModified).toBe(expected.get(entry.url));
    expect(entries.filter((entry) => entry.lastModified)).toHaveLength(expected.size);
  });

  it("contains every page llms.txt links to", () => {
    const text = readFileSync("public/llms.txt", "utf8");
    const links = [...text.matchAll(/\]\((\S+?)\)(?=:)/g)].map((match) => match[1]);
    expect(links.length).toBe(text.match(/^- \[/gm)!.length);
    expect(links.length).toBeGreaterThanOrEqual(13);
    for (const link of links) expect(entries.map((entry) => entry.url)).toContain(link);
  });
});
