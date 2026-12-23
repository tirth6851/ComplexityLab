import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countAllExecutionsToday } from "@/lib/db/executions";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("countAllExecutionsToday", () => {
  it("returns the exact count", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(null, { status: 200, headers: { "Content-Range": "*/12" } }),
    ));
    expect(await countAllExecutionsToday()).toEqual({ ok: true, data: 12 });
  });

  it.each([
    ["the host is unreachable", () => Promise.reject(new TypeError("fetch failed"))],
    ["the table is missing", async () => new Response("", { status: 404 })],
    ["no count is returned", async () => new Response(null, { status: 200 })],
  ])("reports failure, never zero usage, when %s", async (_name, reply) => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(reply));
    expect((await countAllExecutionsToday()).ok).toBe(false);
  });
});
