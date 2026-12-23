import { describe, expect, it, vi } from "vitest";

// Outside a React Server render `cache` is a pass-through, so stand in the
// per-request memoization React applies while rendering a page.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const cache = <T>(fn: () => T) => {
    let value: { result: T } | undefined;
    return () => (value ??= { result: fn() }).result;
  };
  return { ...actual, cache };
});
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "user_1" }),
  currentUser: async () => null,
}));

import { listXpHistory, listUnlockedAchievements, getProgress } from "@/lib/db/progress";
import { listSnippets } from "@/lib/db/snippets";

describe("getOrCreateProfile", () => {
  it("is looked up once for parallel queries and fails them all when the DB is down", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchMock);

    const results = await Promise.all([
      listSnippets(),
      getProgress(),
      listXpHistory(),
      listUnlockedAchievements(),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const res of results) {
      expect(res).toEqual({
        ok: false,
        error: "Saving and history are temporarily unavailable.",
      });
    }
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
