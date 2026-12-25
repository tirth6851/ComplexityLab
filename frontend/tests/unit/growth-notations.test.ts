import { describe, expect, it } from "vitest";
import { growthValue } from "@/lib/analysis/growth";
import { tierFromNotation } from "@/lib/complexity";

describe("notations the rule engine can print", () => {
  it.each<[string, number, string]>([
    ["O(√n)", 32, "good"],
    ["O(n√n)", 1024 * 32, "poor"],
    ["O(n·m)", 1024 ** 2, "poor"],
    ["O(n·m log n)", 1024 ** 2 * 10, "poor"],
    ["O(n² log n)", 1024 ** 2 * 10, "poor"],
    ["O(n⁴)", 1024 ** 4, "poor"],
    ["O(log² n)", 100, "optimal"],
    ["O(V + E)", 1024, "good"],
    ["O((V + E) log V)", 1024 * 10, "fair"],
    ["O(n log log n)", 1024 * 10, "fair"],
    ["O(something)", 1024, "good"],
  ])("%s", (notation, value, tier) => {
    expect(growthValue(notation, 1024)).toBeCloseTo(value);
    expect(tierFromNotation(notation)).toBe(tier);
  });
});
