import type { CodeAnalysis } from "@/lib/ai/types";

/** Why the public calculator answered with the heuristic engine. */
export type HeuristicReason = "ai_off" | "visitor_cap" | "daily_cap" | "ai_failed";

export const HEURISTIC_NOTICES: Record<HeuristicReason, string> = {
  ai_off: "AI analysis is not available for signed-out visitors right now.",
  visitor_cap: "You have used today's free AI analyses.",
  daily_cap: "Today's free AI analyses for all visitors are used up.",
  ai_failed: "The AI service did not answer.",
};

/** False when the rules met something they could not follow. */
export function isSure(analysis: CodeAnalysis): boolean {
  return analysis.confidence >= 0.8;
}
