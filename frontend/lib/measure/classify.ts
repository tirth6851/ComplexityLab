export interface Point {
  n: number;
  /** Milliseconds for one call. */
  ms: number;
}

/** "doubling": n doubles between points. "stepping": n goes up by one. */
export type Mode = "doubling" | "stepping";

export interface Growth {
  /** Every class the timings are consistent with; empty when unclear. */
  notations: string[];
  label: string;
  /** What happened to the time, in plain words. */
  summary: string;
}

const UNCLEAR = "The timings do not match one clear pattern. Try again, or try another input.";

function slope(points: Point[]): number {
  const xs = points.map((p) => Math.log(p.n));
  const ys = points.map((p) => Math.log(p.ms));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const top = xs.reduce((sum, x, i) => sum + (x - mx) * (ys[i] - my), 0);
  return top / xs.reduce((sum, x) => sum + (x - mx) ** 2, 0);
}

const times = (value: number) => (value < 10 ? value.toFixed(1) : Math.round(value).toString());

/**
 * Names the growth class the timings fit. Neighbours that differ only by a log
 * factor cannot be told apart by a stopwatch, so both are returned.
 */
export function classify(all: Point[], mode: Mode): Growth | null {
  const points = all.filter((p) => p.ms > 0 && p.n > 0);
  if (points.length < 4) return null;

  if (mode === "stepping") {
    const tail = points.slice(-5);
    const steps = tail[tail.length - 1].n - tail[0].n;
    const ratio = (tail[tail.length - 1].ms / tail[0].ms) ** (1 / steps);
    const summary = `Each time n goes up by just 1, the time is multiplied by about ${times(ratio)}.`;
    const last = tail[tail.length - 1];
    if (ratio > 4 && ratio > last.n * 0.5) return { notations: ["O(n!)"], label: "O(n!)", summary };
    if (ratio >= 1.3) return { notations: ["O(2ⁿ)"], label: "Exponential, like O(2ⁿ)", summary };
    return { notations: [], label: "Unclear", summary: UNCLEAR };
  }

  const tail = points.slice(-5);
  const k = slope(tail);
  const perDoubling = 2 ** k;
  const summary = `Each time n doubles, the time is multiplied by about ${times(perDoubling)}.`;
  const fit = (notations: string[], label = notations.join(" or ")): Growth => ({ notations, label, summary });

  if (k < 0.32) {
    const overall = points[points.length - 1].ms / points[0].ms;
    const flat = "The time barely changes, even when n becomes much larger.";
    if (overall < 1.3) return { notations: ["O(1)"], label: "O(1)", summary: flat };
    if (overall > 2) {
      return {
        notations: ["O(log n)"],
        label: "O(log n)",
        summary: "The time creeps up slowly while n becomes much larger.",
      };
    }
    return { notations: ["O(1)", "O(log n)"], label: "O(1) or O(log n)", summary: flat };
  }
  if (k > 0.38 && k < 0.65) return fit(["O(√n)"]);
  if (k >= 0.78 && k <= 1.42) return fit(["O(n)", "O(n log n)"]);
  if (k >= 1.7 && k <= 2.42) return fit(["O(n²)", "O(n² log n)"], "O(n²)");
  if (k >= 2.65 && k <= 3.4) return fit(["O(n³)"]);
  return { notations: [], label: "Unclear", summary: `${summary} ${UNCLEAR}` };
}

/** Notations that look the same as another one when every input has size n. */
const SAME_SHAPE: Record<string, string> = {
  "O(n·m)": "O(n²)",
  "O(V + E)": "O(n)",
  "O((V + E) log V)": "O(n log n)",
  "O(n log log n)": "O(n)",
  "O(n√n)": "O(n√n)",
  "O(α(n))": "O(1)",
  "O(n α(n))": "O(n)",
  "O(n·d)": "O(n)",
};

/** null when the measurement cannot settle it. */
export function agrees(notation: string, growth: Growth | null): boolean | null {
  if (!growth || growth.notations.length === 0) return null;
  // n^1.58 or n^2.81 falls between the classes a stopwatch can name.
  if (/n\^\d\.\d/.test(notation)) return null;
  // One more factor of n, or 3 instead of 2, does not show in a few short timings.
  const steep = /(?:\d+ⁿ|n!)\)$/.exec(notation)?.[0];
  if (steep) return growth.notations.includes(steep === "n!)" ? "O(n!)" : "O(2ⁿ)");
  return growth.notations.includes(SAME_SHAPE[notation] ?? notation);
}
