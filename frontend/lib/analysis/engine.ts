import type {
  AnalysisMetric,
  AnalyzeCodeInput,
  CodeAnalysis,
} from "@/lib/ai/types";
import { tierFromNotation, type ComplexityTier } from "@/lib/complexity";
import { notationOf } from "./cost";
import { estimate, estimateFunction } from "./estimate";
import { formatOps, growthValue } from "./growth";

/**
 * Deterministic heuristic complexity engine.
 *
 * No AI, no network: `parse.ts` finds functions and nested loops, `estimate.ts`
 * works out how often each runs, and this file words the result.
 *
 * No static analysis can be right for every program, so anything the rules
 * could not follow is listed in the notes and lowers the confidence.
 */

/* ------------------------------------------------------------------ */
/* Source preprocessing                                                */
/* ------------------------------------------------------------------ */

const PYTHON_NOISE = /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g;
const BRACE_NOISE =
  /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

/**
 * Blank out string literals and comments so they don't trip keyword scans. One
 * pass, so a quote inside a comment (or the reverse) cannot swallow real code.
 */
export function stripNoise(code: string, language: string): string {
  const python = language === "python";
  return code.replace(python ? PYTHON_NOISE : BRACE_NOISE, (text) => {
    if (python ? text[0] === "#" : text[0] === "/") return "";
    return text[0] === "'" ? "''" : text[0] === "`" ? "``" : '""';
  });
}

/** Find declared function names across supported language families. */
export function findFunctionNames(code: string): string[] {
  const names = new Set<string>();
  const patterns = [
    /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g, // JS/TS function decls
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(?[\w\s,:{}[\]<>]*\)?\s*=>/g, // arrow fns
    /\bdef\s+([A-Za-z_]\w*)\s*\(/g, // Python
    /\bfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/g, // Go (incl. methods)
    /\bfn\s+([A-Za-z_]\w*)\s*[(<]/g, // Rust
    /^[ \t]*(?:public|private|protected|static|final|synchronized|[\w<>[\],\s]*?)\s+([a-z]\w*)\s*\([^;]*\)\s*\{/gm, // Java/C++ methods
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(code))) {
      const name = m[1];
      // Skip keywords that the looser method pattern can capture.
      if (!/^(?:if|for|while|switch|return|catch|new|do|else)$/.test(name)) {
        names.add(name);
      }
    }
  }
  return [...names];
}

/* ------------------------------------------------------------------ */
/* Verdict assembly                                                    */
/* ------------------------------------------------------------------ */

const TIER_SUMMARY: Record<ComplexityTier, string> = {
  optimal: "Scales effortlessly — cost barely grows with input size.",
  good: "Solid linear scaling — cost grows in step with input size.",
  fair: "Reasonable scaling, but the log-linear cost will show on large inputs.",
  poor: "Polynomial blow-up — this becomes a bottleneck as inputs grow.",
  critical: "Exponential growth — practical only for very small inputs.",
};

function loopDepthTier(depth: number): ComplexityTier {
  if (depth <= 1) return "optimal";
  if (depth === 2) return "fair";
  return "critical";
}

/** A word, not a percentage: the rules have no measured probability of being right. */
function confidenceWord(confidence: number): string {
  if (confidence >= 0.8) return "High";
  return confidence >= 0.6 ? "Medium" : "Low";
}

function buildMetrics(
  time: string,
  space: string,
  loopDepth: number,
  confidence: number,
): AnalysisMetric[] {
  const N = 1000;
  const ops = growthValue(time, N);
  const units = growthValue(space, N);

  return [
    {
      id: "ops",
      label: `EST. OPS @ N=${N}`,
      value: formatOps(ops),
      fraction: Math.min(1, Math.log10(Math.max(ops, 1)) / 9),
      tier: tierFromNotation(time),
      hint: `${time} growth at n = ${N}`,
    },
    {
      id: "space",
      label: `EST. MEMORY @ N=${N}`,
      value: `${formatOps(units)} units`,
      fraction: Math.min(1, Math.log10(Math.max(units, 1)) / 6),
      tier: tierFromNotation(space),
      hint: `${space} auxiliary space`,
    },
    {
      id: "depth",
      label: "MAX LOOP DEPTH",
      value: `${loopDepth}`,
      fraction: Math.min(1, loopDepth / 4),
      tier: loopDepthTier(loopDepth),
      hint: loopDepth >= 2 ? "Nested iteration detected" : "No nested iteration",
    },
    {
      id: "confidence",
      label: "ENGINE CONFIDENCE",
      value: confidenceWord(confidence),
      fraction: confidence,
      tier: "accent",
      hint: "How much of the code the rules recognised",
    },
  ];
}

/**
 * Analyze source code and produce a full `CodeAnalysis`.
 * Pure and deterministic: same input → same output.
 */
export function analyzeCode(input: AnalyzeCodeInput): CodeAnalysis {
  const language = input.language.toLowerCase();
  // Long runs of blank lines or spaces carry no signal and make several patterns
  // below backtrack cubically (a few KB would hang the request), so drop blank
  // lines and collapse spaces. Indentation matters only to the Python loop scan.
  const lines = stripNoise(input.code, language)
    .split("\n")
    .filter((l) => l.trim().length > 0);
  const source = lines.join("\n");
  const code = source.replace(/[^\S\n]+/g, " ");
  const meaningfulLines = lines.length;

  if (meaningfulLines === 0) {
    return {
      time: { notation: "O(1)", tier: "optimal", reason: "No executable statements found." },
      space: { notation: "O(1)", tier: "optimal", reason: "No allocations found." },
      verdict: "Nothing to analyze yet — paste some code or load a sample.",
      notes: ["The submitted source contained no executable statements."],
      metrics: buildMetrics("O(1)", "O(1)", 0, 0.3),
      confidence: 0.3,
      provider: "mock",
    };
  }

  const { loopDepth, recursive, doubts, notes: found, reason: special, ...costs } = estimate(
    // Python's indentation carries meaning; elsewhere runs of spaces do not.
    language === "python" ? source : code,
    language,
  );
  const time = notationOf(costs.time);
  const space = notationOf(costs.space);

  const notes = [...found];
  if (loopDepth > 1) notes.unshift(`Loops are nested ${loopDepth} deep.`);
  else if (loopDepth === 1) notes.unshift("There are loops, but none inside another.");
  if (notes.length === 0) notes.push("No loop, recursion or call that grows with the input was found.");
  for (const doubt of doubts.slice(0, 3)) notes.push(`Not sure about: ${doubt}.`);

  let confidence = 0.9 - 0.25 * Math.min(doubts.length, 2);
  if (meaningfulLines === 0) confidence = 0.4;
  if (meaningfulLines > 120) confidence -= 0.2;
  confidence = Math.max(0.4, confidence);

  const timeTier = tierFromNotation(time);
  const reason =
    special ??
    (time === "O(1)"
      ? "Nothing here repeats more often as the input grows."
      : recursive
        ? "Counted from how often the function calls itself and the work in each call."
        : loopDepth > 0
          ? "Counted from how often the loops run and the work inside them."
          : "Comes from a library call that reads the whole input.");

  return {
    time: { notation: time, tier: timeTier, reason },
    space: {
      notation: space,
      tier: tierFromNotation(space),
      reason:
        space === "O(1)"
          ? "No extra memory that grows with the input."
          : "Extra collections, copies or the call stack grow with the input.",
    },
    verdict: `${time} time, ${space} space. ${TIER_SUMMARY[timeTier]}`,
    notes,
    metrics: buildMetrics(time, space, loopDepth, confidence),
    confidence,
    provider: "mock",
  };
}

/** Time complexity of one function in the code, or null when it is not found. */
export function timeOfFunction(code: string, language: string, name: string): string | null {
  const cost = estimateFunction(stripNoise(code.replace(/\r\n?/g, "\n"), language), language, name);
  return cost && notationOf(cost);
}
