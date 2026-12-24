import { describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";

const withClerk = vi.fn(() => new Response("clerk"));
vi.mock("@clerk/nextjs/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clerk/nextjs/server")>()),
  clerkMiddleware: () => withClerk,
}));

const { default: proxy } = await import("@/proxy");

const run = (path: string) => {
  withClerk.mockClear();
  proxy(new NextRequest(`https://example.com${path}`), {} as NextFetchEvent);
  return withClerk.mock.calls.length === 1;
};

describe("proxy", () => {
  it.each(["/", "/faq", "/big-o-calculator", "/algorithms/quicksort", "/opengraph-image", "/llms.txt"])(
    "leaves the public page %s alone",
    (path) => expect(run(path)).toBe(false),
  );
  it.each(["/dashboard", "/analyzer", "/sign-in", "/sign-up", "/sso-callback", "/api/analyze"])(
    "runs Clerk on %s",
    (path) => expect(run(path)).toBe(true),
  );
});
