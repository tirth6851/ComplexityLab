import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getAnalysisProvider } from "@/lib/ai";
import { mockProvider } from "@/lib/ai/providers/mock";
import { isLanguageId } from "@/lib/analysis/languages";
import { logEvent } from "@/lib/log";
import { rateLimit, takeSharedDaily } from "@/lib/rate-limit";
import {
  PUBLIC_AI_DAILY_CAP_DEFAULT,
  PUBLIC_AI_IP_DAILY_CAP,
  PUBLIC_MAX_CODE_LENGTH,
  PUBLIC_RATE_LIMIT,
} from "@/lib/limits";
import type { AnalyzeCodeInput, CodeAnalysis } from "@/lib/ai/types";
import type { HeuristicReason } from "@/lib/analysis/public-result";

/**
 * POST /api/analyze/public — analysis for signed-out visitors.
 *
 * Anyone can call this, so an AI call happens only after the shared store has
 * granted both a per-IP and a site-wide daily unit. In every other case the
 * built-in heuristic engine answers and `reason` says why.
 *
 * Submitted code is never stored or logged.
 */

/** Generous for 10,000 characters of JSON-escaped code. */
const MAX_BODY_BYTES = 100_000;

/** The IP is hashed so it never reaches the store or the logs as-is.
 *  Vercel sets these headers itself, so a caller cannot choose the value. */
function visitorKey(request: Request): string {
  const ip =
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

function globalDailyCap(): number {
  const value = Number.parseInt(process.env.PUBLIC_AI_DAILY_CAP ?? "", 10);
  return Number.isFinite(value) && value >= 0 ? value : PUBLIC_AI_DAILY_CAP_DEFAULT;
}

async function analyze(
  input: AnalyzeCodeInput,
  visitor: string,
): Promise<{ analysis: CodeAnalysis; reason: HeuristicReason | null }> {
  const heuristic = async (reason: HeuristicReason) => ({
    analysis: await mockProvider.analyze(input),
    reason,
  });

  const provider = getAnalysisProvider();
  if (provider.id === "mock") return heuristic("ai_off");

  // Visitor first: someone over their own allowance must not spend the shared one.
  const own = await takeSharedDaily(`public-ai:ip:${visitor}`, PUBLIC_AI_IP_DAILY_CAP);
  if (own === "unavailable") return heuristic("ai_off");
  if (own === "exhausted") return heuristic("visitor_cap");

  const global = await takeSharedDaily("public-ai:all", globalDailyCap());
  if (global === "unavailable") return heuristic("ai_off");
  if (global === "exhausted") return heuristic("daily_cap");

  const analysis = await provider.analyze(input);
  // The Groq provider falls back to the heuristic engine on its own.
  return { analysis, reason: analysis.provider === "mock" ? "ai_failed" : null };
}

function fail(status: number, error: string, headers?: HeadersInit) {
  return NextResponse.json({ error }, { status, headers });
}

export async function POST(request: Request) {
  const visitor = visitorKey(request);

  const burst = await rateLimit(`public-analyze:${visitor}`, PUBLIC_RATE_LIMIT);
  if (!burst.ok) {
    const seconds = Math.max(1, Math.ceil(burst.retryAfterMs / 1000));
    return fail(429, `Too many analyses. Try again in ${seconds}s.`, {
      "Retry-After": `${seconds}`,
    });
  }

  const tooLarge = `Code is too large (max ${PUBLIC_MAX_CODE_LENGTH.toLocaleString("en-US")} characters).`;
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return fail(413, tooLarge);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Invalid JSON body.");
  }
  const { code, language } = (body ?? {}) as { code?: unknown; language?: unknown };

  if (typeof code !== "string" || code.trim().length === 0) {
    return fail(400, "Provide some code to analyze.");
  }
  if (code.length > PUBLIC_MAX_CODE_LENGTH) return fail(413, tooLarge);
  if (typeof language !== "string" || !isLanguageId(language)) {
    return fail(400, "Unsupported language.");
  }

  try {
    const { analysis, reason } = await analyze({ code, language }, visitor);
    logEvent("analyze.public", {
      language,
      chars: code.length,
      provider: analysis.provider,
      reason,
    });
    return NextResponse.json({ analysis, reason });
  } catch (e) {
    logEvent("analyze.public_error", {
      language,
      chars: code.length,
      message: e instanceof Error ? e.message : "unknown",
    });
    return fail(500, "The analysis engine hit an unexpected error. Try again.");
  }
}
