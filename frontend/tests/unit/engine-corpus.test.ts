import { describe, expect, it } from "vitest";
import { analyzeCode } from "@/lib/analysis/engine";
import corpus from "../fixtures/complexity-corpus.json";

interface Program {
  name: string;
  language: string;
  code: string;
  /** Every notation a fair marker would accept, usual answer first. */
  time: string[];
  space: string[];
}

describe("rule engine on programs with known answers", () => {
  it.each(corpus as Program[])("$language: $name", ({ code, language, time, space }) => {
    const result = analyzeCode({ code, language });
    expect(time).toContain(result.time.notation);
    if (space.length) expect(space).toContain(result.space.notation);
  });

  it("covers every supported language", () => {
    expect(new Set((corpus as Program[]).map((p) => p.language)).size).toBe(7);
  });
});

describe("saying when it is not sure", () => {
  it("lowers confidence and says why when a loop cannot be followed", () => {
    const result = analyzeCode({
      language: "python",
      code: "def f(n):\n    while not finished(n):\n        n = shuffle(n)\n    return n",
    });
    expect(result.confidence).toBeLessThan(0.8);
    expect(result.notes.join(" ")).toMatch(/Not sure about/);
  });

  it("stays confident on a plain loop", () => {
    const result = analyzeCode({ language: "python", code: "def f(a):\n    t = 0\n    for x in a:\n        t += x\n    return t" });
    expect(result.confidence).toBeGreaterThanOrEqual(0.8);
    expect(result.metrics.find((m) => m.id === "confidence")?.value).toBe("High");
  });
});

describe("hostile input", () => {
  it.each([
    ["deep brackets", "[".repeat(10_000)],
    ["deep calls", "f(".repeat(10_000)],
    ["many loops", "for (;;) ".repeat(3_000)],
    ["nested blocks", "for (let i = 0; i < n; i++) {".repeat(1_500)],
    ["many assignments", "a = a + b\n".repeat(3_000)],
    ["long names", `${"x".repeat(20_000)} = 1`],
    ["dollar names", "a$".repeat(5_000)],
    ["comprehension chain", `[x ${"for a in b ".repeat(3_000)}]`],
    ["call chain", Array.from({ length: 2_000 }, (_, i) => `function a${i}(n) { a${i + 1}(n); }`).join("\n")],
    ["many functions", "def f(a):\n    return g(a)\n".repeat(1_200)],
  ])("answers quickly for %s", (_name, code) => {
    for (const language of ["python", "javascript", "cpp"]) {
      const startedAt = performance.now();
      analyzeCode({ code, language });
      expect(performance.now() - startedAt).toBeLessThan(2_000);
    }
  });
});
