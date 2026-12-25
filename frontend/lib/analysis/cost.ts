/**
 * Growth-rate arithmetic for the rule engine: a cost is n^p · (log n)^l, or an
 * exponential/factorial, plus the labels needed to print it the usual way.
 */
export interface Cost {
  p: number;
  /** 0.5 stands for log log n. */
  l: number;
  /** 1 = 2ⁿ, 2 = n!. Dominates p and l. */
  x: 0 | 1 | 2;
  /** Two independent input sizes: print n·m, not n². */
  mixed?: boolean;
  /** Times α(n), the almost constant cost of a union-find step. */
  alpha?: boolean;
  /** Radix sorts: one pass per digit of the largest value. */
  digits?: boolean;
  /** What an exponential is raised from, when it is not 2. */
  base?: number;
  /** Power of n to print in front of an exponential or factorial, as in n · 2ⁿ. */
  factor?: number;
  /** Random shuffling until sorted: n · n! on average, with no worst case. */
  random?: boolean;
  /** Linear in vertices plus edges. */
  graph?: boolean;
  /** Which input this grows with, when it is a single known one. */
  dim?: string | null;
}

export const ONE: Cost = { p: 0, l: 0, x: 0 };
export const LOG: Cost = { p: 0, l: 1, x: 0 };
export const LIN: Cost = { p: 1, l: 0, x: 0 };
export const SQRT: Cost = { p: 0.5, l: 0, x: 0 };
export const NLOGN: Cost = { p: 1, l: 1, x: 0 };
export const EXP: Cost = { p: 0, l: 0, x: 1 };
export const FACT: Cost = { p: 0, l: 0, x: 2 };
export const ALPHA: Cost = { p: 0, l: 0, x: 0, alpha: true };
export const SHUFFLES: Cost = { p: 1, l: 0, x: 2, factor: 1, random: true };
export const DIGITS: Cost = { p: 0, l: 0, x: 0, digits: true };
export const GRAPH: Cost = { p: 1, l: 0, x: 0, graph: true };

const weight = (c: Cost) =>
  c.x * 1e6 + c.p * 1000 + c.l * 10 + (c.factor ?? 0) * 3e5 + ((c.base ?? 2) - 2) * 2e4 + (c.digits ? 4 : 0) + (c.alpha ? 3 : 0) + (c.graph ? 2 : 0) + (c.mixed ? 1 : 0);

export function maxCost(...costs: Cost[]): Cost {
  return costs.reduce((a, b) => (weight(b) > weight(a) ? b : a), ONE);
}

export const isOne = (c: Cost) => weight(c) === 0;

export function mul(a: Cost, b: Cost): Cost {
  if (isOne(a)) return b;
  if (isOne(b)) return a;
  const p = a.p + b.p;
  return {
    p,
    l: a.l + b.l,
    x: Math.max(a.x, b.x) as Cost["x"],
    mixed: a.mixed || b.mixed,
    alpha: a.alpha || b.alpha,
    digits: a.digits || b.digits,
    base: a.base ?? b.base,
    factor: a.factor ?? b.factor,
    random: a.random || b.random,
    graph: (a.graph || b.graph) && p === 1,
    dim: a.p > 0 && b.p > 0 ? null : (a.dim ?? b.dim),
  };
}

const SUPERSCRIPT = ["", "", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"];

export function notationOf(c: Cost): string {
  if (c.x) {
    const front = c.factor ? `n${SUPERSCRIPT[Math.min(c.factor, 9)]} · ` : "";
    return `O(${front}${c.x === 2 ? "n!" : `${c.base ?? 2}ⁿ`})`;
  }
  // Next to a logarithm, α(n) is too small to matter.
  const alpha = c.alpha && c.l === 0 ? "α(n)" : "";
  if (c.graph) return c.l >= 1 ? "O((V + E) log V)" : "O(V + E)";
  if (c.digits && c.p === 0) return "O(log n)";
  const whole = Math.floor(c.p);
  const odd = c.p % 1 !== 0 && c.p % 1 !== 0.5;
  const power =
    odd ? `n^${c.p.toFixed(2)}` : c.mixed && c.p === 2 ? "n·m" : whole > 0 ? `n${SUPERSCRIPT[Math.min(whole, 9)]}` : "";
  const poly = power + (c.p % 1 && !odd ? "√n" : "") + (c.digits ? "·d" : "");
  const logs = c.l === 0 ? "" : c.l < 1 ? "log log n" : c.l >= 2 ? "log² n" : "log n";
  return `O(${[poly, logs, alpha].filter(Boolean).join(" ") || "1"})`;
}
