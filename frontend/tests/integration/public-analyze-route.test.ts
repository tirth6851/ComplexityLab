import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SENTINEL = "PRIV_SENTINEL_XYZ";
const CODE = `for x in items:\n    print(x)  # ${SENTINEL}`;

/** Fake Upstash counters and Groq, routed by URL. */
let counts: Map<string, number>;
let storeBodies: string[];
let groqCalls: number;
let storeDown: boolean;
let groqDown: boolean;

async function fakeFetch(url: string | URL, init?: RequestInit): Promise<Response> {
  const body = String(init?.body);
  if (String(url).includes("groq.com")) {
    groqCalls++;
    if (groqDown) return new Response("", { status: 500 });
    const content = JSON.stringify({
      time: { notation: "O(n)", reason: "one loop" },
      space: { notation: "O(1)", reason: "no allocation" },
    });
    return Response.json({ choices: [{ message: { content } }] });
  }
  storeBodies.push(body);
  if (storeDown) return new Response("", { status: 500 });
  const commands = JSON.parse(body) as string[][];
  return Response.json(
    commands.map(([command, key]) => {
      if (command === "INCR") {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return { result: counts.get(key) };
      }
      return { result: command === "ZCARD" ? 0 : 1 };
    }),
  );
}

/** lib/rate-limit reads the store variables at import, so load it fresh. */
async function load({ store = true } = {}) {
  vi.resetModules();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", store ? "https://store.test" : "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", store ? "token" : "");
  return (await import("@/app/api/analyze/public/route")).POST;
}

function request(ip = "203.0.113.7", code: string = CODE): Request {
  return new Request("http://localhost:3000/api/analyze/public", {
    method: "POST",
    headers: { "x-real-ip": ip },
    body: JSON.stringify({ code, language: "python" }),
  });
}

const globalCount = () =>
  [...counts].find(([key]) => key.startsWith("public-ai:all:"))?.[1] ?? 0;

describe("POST /api/analyze/public", () => {
  let logged: string[];

  beforeEach(() => {
    counts = new Map();
    storeBodies = [];
    groqCalls = 0;
    storeDown = false;
    groqDown = false;
    logged = [];
    vi.spyOn(console, "log").mockImplementation((line) => void logged.push(String(line)));
    vi.stubGlobal("fetch", vi.fn(fakeFetch));
    vi.stubEnv("AI_PROVIDER", "groq");
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.stubEnv("PUBLIC_AI_DAILY_CAP", "");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function reasonFor(res: Response) {
    expect(res.status).toBe(200);
    return ((await res.json()) as { reason: string | null }).reason;
  }

  it("answers with AI, without sign-in, while under the limits", async () => {
    const POST = await load();
    expect(await reasonFor(await POST(request()))).toBeNull();
    expect(groqCalls).toBe(1);
  });

  it("makes no AI call without a shared store", async () => {
    const POST = await load({ store: false });
    expect(await reasonFor(await POST(request()))).toBe("ai_off");
    expect(groqCalls).toBe(0);
  });

  it("makes no AI call when the shared store fails", async () => {
    storeDown = true;
    const POST = await load();
    expect(await reasonFor(await POST(request()))).toBe("ai_off");
    expect(groqCalls).toBe(0);
  });

  it("stops AI for one IP after 5 a day without spending the shared cap", async () => {
    const POST = await load();
    for (let i = 0; i < 5; i++) await POST(request());
    expect(await reasonFor(await POST(request()))).toBe("visitor_cap");
    expect(groqCalls).toBe(5);
    expect(globalCount()).toBe(5);
  });

  it("stops AI for everyone at the daily cap", async () => {
    vi.stubEnv("PUBLIC_AI_DAILY_CAP", "2");
    const POST = await load();
    await POST(request("198.51.100.1"));
    await POST(request("198.51.100.2"));
    expect(await reasonFor(await POST(request("198.51.100.3")))).toBe("daily_cap");
    expect(groqCalls).toBe(2);
  });

  it("labels the result as heuristic when the AI call fails", async () => {
    groqDown = true;
    const POST = await load();
    expect(await reasonFor(await POST(request()))).toBe("ai_failed");
  });

  it("rejects code over 10,000 characters", async () => {
    const POST = await load();
    const res = await POST(request("203.0.113.8", "x".repeat(10_001)));
    expect(res.status).toBe(413);
    expect(groqCalls).toBe(0);
  });

  it("returns 429 after 10 requests in a minute from one IP", async () => {
    const POST = await load({ store: false });
    for (let i = 0; i < 10; i++) expect((await POST(request())).status).toBe(200);
    const res = await POST(request());
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toMatch(/^\d+$/);
  });

  it("keeps code out of the store and logs, and the raw IP out of both", async () => {
    const POST = await load();
    await POST(request());
    const written = [...storeBodies, ...logged].join("\n");
    expect(written).not.toContain(SENTINEL);
    expect(written).not.toContain("203.0.113.7");
  });
});
