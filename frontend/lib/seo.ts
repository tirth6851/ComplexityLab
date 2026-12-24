// Not SITE.url: that falls back to localhost, which must never reach crawlers.
export const BASE_URL = "https://www.complexitylab.top";

// A page-level `openGraph` object replaces the root one, including the image from
// app/opengraph-image.tsx, so every such page has to list it again.
export const OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "ComplexityLab: Free Big-O calculator",
};

export const ORGANIZATION = {
  "@type": "Organization",
  name: "ComplexityLab",
  url: BASE_URL,
  logo: `${BASE_URL}/brand/icon.svg`,
};

/** `<` is escaped so the JSON cannot close the surrounding <script> tag. */
export function toJsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
