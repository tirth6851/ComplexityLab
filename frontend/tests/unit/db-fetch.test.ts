import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { DB_READ_TIMEOUT_MS, dbFetch } from "@/lib/db/fetch";

const query = () =>
  createClient("https://db.example.test", "key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: dbFetch },
  })
    .from("profiles")
    .select("*")
    .eq("clerk_user_id", "u1")
    .maybeSingle();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("dbFetch through the real supabase client", () => {
  it("fails after one attempt, with no backoff, when the host does not resolve", async () => {
    const fetchMock = vi.fn().mockRejectedValue(
      new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND db") }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const startedAt = Date.now();
    const res = await query();

    expect(res.data).toBeNull();
    expect(res.error?.message).toContain("ENOTFOUND");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Date.now() - startedAt).toBeLessThan(900);
  });

  it.each([503, 520])("does not retry HTTP %i", async (status) => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response("", { status }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await query();
    expect(res.error?.message).toContain(String(status));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("passes successful responses through", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([{ id: "p1" }])));
    expect((await query()).data).toEqual({ id: "p1" });
  });

  it("gives up on a hanging read at the read timeout", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener("abort", () => reject(new Error("timed out")));
        }),
      ),
    );
    const pending = dbFetch("https://db.example.test/rest/v1/x");
    controller.abort();
    expect((await pending).status).toBe(504);
    expect(timeout).toHaveBeenCalledWith(DB_READ_TIMEOUT_MS);
  });
});
