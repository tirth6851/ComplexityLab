import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a data-soft-nav href={href} {...props}>
      {children}
    </a>
  ),
}));

import { HeroSectionNexus } from "@/components/ui/hero-section-nexus";

const NEEDS_CLERK = /^\/(dashboard|analyzer|analyses|snippets|sign-in)/;

describe("public links into signed-in pages", () => {
  afterEach(() => vi.restoreAllMocks());

  it("load the whole page, so Clerk can renew an expired session", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<HeroSectionNexus />);
    fireEvent.click(screen.getByRole("button", { name: "Toggle navigation" }));

    const links = screen.getAllByRole("link");
    const authed = links.filter((l) => NEEDS_CLERK.test(l.getAttribute("href") ?? ""));
    expect(authed.length).toBeGreaterThanOrEqual(12);
    for (const link of authed) expect(link).not.toHaveAttribute("data-soft-nav");
    for (const link of screen.getAllByRole("link", { name: "Cheat Sheet" })) {
      expect(link).toHaveAttribute("data-soft-nav");
    }
  });

  it.each(["app/page.tsx", "app/about/page.tsx"])("%s has no client-side link to them", (path) => {
    expect(readFileSync(path, "utf8")).not.toMatch(
      /<Link\s+href="\/(dashboard|analyzer|analyses|snippets|sign-in|sign-up)/,
    );
  });
});
