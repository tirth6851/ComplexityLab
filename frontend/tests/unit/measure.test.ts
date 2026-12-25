import { afterEach, describe, expect, it, vi } from "vitest";
import { agrees, classify, type Mode, type Point } from "@/lib/measure/classify";
import { findRunnable, mainFunction, type InputKind } from "@/lib/measure/inputs";
import { sameNotation } from "@/lib/complexity";
import { measure } from "@/lib/measure/run";
import { WORKER_SOURCE } from "@/lib/measure/worker-source";

const doubling = (cost: (n: number) => number): Point[] =>
  Array.from({ length: 9 }, (_, i) => 16 * 2 ** i).map((n) => ({ n, ms: cost(n) }));

describe("classify", () => {
  it.each<[string, (n: number) => number]>([
    ["O(1)", () => 0.001],
    ["O(log n)", (n) => 0.0001 * Math.log2(n)],
    ["O(√n)", (n) => 0.001 * Math.sqrt(n)],
    ["O(n)", (n) => 0.001 * n + 0.002],
    ["O(n log n)", (n) => 0.001 * n * Math.log2(n)],
    ["O(n²)", (n) => 1e-6 * n * n + 0.0001 * n],
    ["O(n³)", (n) => 1e-9 * n ** 3 + 1e-7 * n],
  ])("recognises %s", (notation, cost) => {
    expect(classify(doubling(cost), "doubling")?.notations).toContain(notation);
  });

  it("recognises exponential and factorial growth from single steps", () => {
    const steps = (cost: (n: number) => number) =>
      Array.from({ length: 8 }, (_, i) => ({ n: i + 4, ms: cost(i + 4) }));
    const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));
    expect(classify(steps((n) => 2 ** n), "stepping")?.notations).toEqual(["O(2ⁿ)"]);
    expect(classify(steps((n) => 1.618 ** n), "stepping")?.notations).toEqual(["O(2ⁿ)"]);
    expect(classify(steps(factorial), "stepping")?.notations).toEqual(["O(n!)"]);
  });

  it("says unclear between classes and nothing with too few points", () => {
    expect(classify(doubling((n) => n ** 1.55), "doubling")?.notations).toEqual([]);
    expect(classify(doubling((n) => n).slice(0, 3), "doubling")).toBeNull();
  });
});

describe("agrees", () => {
  const linear = classify(doubling((n) => n), "doubling");
  it("compares by shape, and stays silent when unclear", () => {
    expect(agrees("O(n)", linear)).toBe(true);
    expect(agrees("O(V + E)", linear)).toBe(true);
    expect(agrees("O(n²)", linear)).toBe(false);
    expect(agrees("O(n)", null)).toBeNull();
  });

  it("does not call a match a mismatch for the finer answers", () => {
    const exponential = { notations: ["O(2ⁿ)"], label: "", summary: "" };
    const factorial = { notations: ["O(n!)"], label: "", summary: "" };
    expect(agrees("O(n · 2ⁿ)", exponential)).toBe(true);
    expect(agrees("O(3ⁿ)", exponential)).toBe(true);
    expect(agrees("O(n · n!)", factorial)).toBe(true);
    expect(agrees("O(n · 2ⁿ)", linear)).toBe(false);
    expect(agrees("O(n·d)", linear)).toBe(true);
    expect(agrees("O(n^2.81)", linear)).toBeNull();
  });
});

describe("findRunnable", () => {
  it("finds top-level functions in every style and guesses inputs", () => {
    const code = `
      export function search(sortedNums, target) { let lo = 0; const mid = 1; return sortedNums[mid] === target; }
      const fib = (n) => n < 2 ? n : fib(n - 1) + fib(n - 2);
      const total = list => list.reduce((a, b) => a + b, 0);
      const upper = function (s, extra = 2) { function inner(x) {} return s.toUpperCase(); };
      // function ghost(a) {}
    `;
    expect(findRunnable(code)).toEqual([
      { name: "search", params: [{ name: "sortedNums", kind: "sorted" }, { name: "target", kind: "missing" }] },
      { name: "fib", params: [{ name: "n", kind: "size" }] },
      { name: "total", params: [{ name: "list", kind: "array" }] },
      { name: "upper", params: [{ name: "s", kind: "string" }, { name: "extra", kind: "omit" }] },
    ]);
  });

  it("prefers the function that uses the others", () => {
    const code = "function swap(a, i) { a[i] = 0; }\nfunction sort(a) { swap(a, 1); }";
    expect(mainFunction(code, findRunnable(code))).toBe("sort");
  });
});

/**
 * Runs the real worker source with a stand-in for the worker's global object.
 * The clock counts operations, so a busy test machine cannot change the result.
 */
const ops = globalThis as unknown as { __ops: number };
function runWorker(code: string, name: string, kinds: InputKind[]) {
  const messages: Record<string, unknown>[] = [];
  const self: Record<string, unknown> = { postMessage: (m: Record<string, unknown>) => messages.push(m) };
  ops.__ops = 0;
  new Function("self", "performance", WORKER_SOURCE)(self, { now: () => (ops.__ops += 1) / 50_000 });
  (self.onmessage as (e: unknown) => void)({ data: { code, name, kinds } });
  const from = messages.map((m) => m.type).lastIndexOf("restart") + 1;
  const points = messages.slice(from).filter((m) => m.type === "point") as unknown as Point[];
  const last = messages[messages.length - 1];
  return { points, last, growth: classify(points, last.mode as Mode) };
}

describe("worker source", () => {
  it("times a quadratic loop", () => {
    const code =
      "function f(a) { let c = 0; for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length; j++) { __ops++; if (a[i] < a[j]) c++; } return c; }";
    const { last, growth } = runWorker(code, "f", ["array"]);
    expect(last).toMatchObject({ type: "done", mode: "doubling" });
    expect(growth?.notations).toContain("O(n²)");
  }, 20_000);

  it("switches to single steps for exponential code", () => {
    const { last, growth } = runWorker("function fib(n) { __ops++; return n < 2 ? n : fib(n-1) + fib(n-2); }", "fib", ["size"]);
    expect(last).toMatchObject({ type: "done", mode: "stepping" });
    expect(growth?.notations).toEqual(["O(2ⁿ)"]);
  }, 20_000);

  it("reports errors from the code", () => {
    expect(runWorker("function f(a) { return a.b.c; }", "f", ["array"]).last).toMatchObject({ type: "error" });
    expect(runWorker("function f( {", "f", []).last).toMatchObject({ type: "error" });
  });
});

describe("measure", () => {
  afterEach(() => vi.useRealTimers());
  const job = { code: "function f(n) {}", name: "f", kinds: ["size"] as InputKind[] };
  const send = (data: unknown, source: MessageEventSource | null) =>
    window.dispatchEvent(new MessageEvent("message", { data, source }));
  const sandbox = () => document.querySelector<HTMLIFrameElement>("iframe[title='Timing sandbox']");

  it("runs in a frame with no origin and no network", async () => {
    const pending = measure(job);
    const frame = sandbox()!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.srcdoc).toContain("default-src 'none'");
    expect(frame.srcdoc).not.toContain("connect-src");
    send({ type: "point", n: 1, ms: 1 }, window);
    send({ type: "point", n: "9", ms: 1 }, frame.contentWindow);
    send({ type: "point", n: 16, ms: 2 }, frame.contentWindow);
    send({ type: "done" }, frame.contentWindow);
    expect(await pending).toEqual({ points: [{ n: 16, ms: 2 }], mode: "doubling", stopped: false });
    await vi.waitFor(() => expect(sandbox()).toBeNull(), { timeout: 4_000 });
  });

  it("removes the frame when the code never answers", async () => {
    vi.useFakeTimers();
    const pending = measure(job);
    const stop = vi.spyOn(sandbox()!.contentWindow!, "postMessage");
    await vi.advanceTimersByTimeAsync(7_000);
    expect(await pending).toMatchObject({ stopped: true });
    expect(stop).toHaveBeenCalledWith("stop", "*");
    await vi.advanceTimersByTimeAsync(4_000);
    expect(sandbox()).toBeNull();
  });
});

describe("sameNotation", () => {
  it("ignores spelling but not growth", () => {
    expect(sameNotation("O(n^2)", "O(n²)")).toBe(true);
    expect(sameNotation("O(m * n)", "O(n·m)")).toBe(true);
    expect(sameNotation("O(V+E)", "O(V + E)")).toBe(true);
    expect(sameNotation("O(2^n)", "O(2ⁿ)")).toBe(true);
    expect(sameNotation("O(n)", "O(n log n)")).toBe(false);
  });
});
