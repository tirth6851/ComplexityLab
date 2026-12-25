import { describe, expect, it } from "vitest";
import { analyzeCode, timeOfFunction } from "@/lib/analysis/engine";
import { growthValue } from "@/lib/analysis/growth";
import { tierFromNotation } from "@/lib/complexity";

const UNION_FIND = `class UnionFind:
    def __init__(self, n):
        self.parent = list(range(n))
        self.rank = [0] * n

    def find(self, x):
        # Path compression: flattens the tree structure
        if self.parent[x] != x:
            self.parent[x] = self.find(self.parent[x])
        return self.parent[x]

    def union(self, x, y):
        root_x = self.find(x)
        root_y = self.find(y)
        if root_x == root_y:
            return
        # Union by rank: keeps the tree shallow
        if self.rank[root_x] < self.rank[root_y]:
            self.parent[root_x] = root_y
        elif self.rank[root_x] > self.rank[root_y]:
            self.parent[root_y] = root_x
        else:
            self.parent[root_y] = root_x
            self.rank[root_x] += 1

uf = UnionFind(10)
uf.union(1, 2)
uf.union(2, 3)
print(uf.find(1) == uf.find(3))  # True
`;

const BOGOSORT = `import random

def is_sorted(arr):
    return all(arr[i] <= arr[i + 1] for i in range(len(arr) - 1))

def bogosort(arr):
    while not is_sorted(arr):
        random.shuffle(arr)
    return arr

print(bogosort([3, 1, 4, 2]))
`;

const JOIN_BY_SIZE = `
function union(a, b) {
  a = find(a); b = find(b);
  if (a === b) return;
  if (size[a] < size[b]) [a, b] = [b, a];
  parent[b] = a; size[a] += size[b];
}`;

describe("union-find", () => {
  it("separates setting up from the almost constant operations", () => {
    const result = analyzeCode({ code: UNION_FIND, language: "python" });
    expect(result.time.notation).toBe("O(n)");
    expect(result.time.reason).toMatch(/Setting up the n items takes O\(n\), once.*O\(α\(n\)\)/);
    expect(result.space.notation).toBe("O(n)");
    expect(timeOfFunction(UNION_FIND, "python", "find")).toBe("O(α(n))");
    expect(timeOfFunction(UNION_FIND, "python", "union")).toBe("O(α(n))");
  });

  it.each([
    ["recursive, one line", "function find(x) { return parent[x] === x ? x : (parent[x] = find(parent[x])); }"],
    ["path halving", "function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }"],
  ])("knows %s", (_, find) => {
    expect(timeOfFunction(find + JOIN_BY_SIZE, "javascript", "union")).toBe("O(α(n))");
    // Only one of the two tricks gives a logarithm, and neither gives a chain.
    expect(timeOfFunction(find, "javascript", "find")).toBe("O(log n)");
  });

  it("keeps the plain version linear", () => {
    const find = "function find(x) { while (parent[x] !== x) { x = parent[x]; } return x; }";
    expect(timeOfFunction(find, "javascript", "find")).toBe("O(n)");
    expect(timeOfFunction(find + JOIN_BY_SIZE, "javascript", "find")).toBe("O(log n)");
  });

  it("multiplies by the number of operations", () => {
    const loop = `${UNION_FIND}
def join_all(uf, pairs):
    for a, b in pairs:
        uf.union(a, b)
`;
    expect(analyzeCode({ code: loop, language: "python" }).time.notation).toBe("O(n α(n))");
  });
});

describe("bogosort", () => {
  it.each([
    ["python", BOGOSORT],
    ["python", "def bogo(a):\n    if is_sorted(a):\n        return a\n    random.shuffle(a)\n    return bogo(a)\n"],
    ["javascript", "function bogo(a) { while (!isSorted(a)) { shuffle(a); } return a; }"],
    ["java", "static void bogo(List<Integer> a) { while (!isSorted(a)) { Collections.shuffle(a); } }"],
    ["cpp", "void bogo(std::vector<int>& a) { while (!std::is_sorted(a.begin(), a.end())) std::shuffle(a.begin(), a.end(), rng); }"],
  ])("is n · n! on average (%s)", (language, code) => {
    const { time } = analyzeCode({ code, language });
    expect(time.notation).toBe("O(n · n!)");
    expect(time.tier).toBe("critical");
    expect(time.reason).toMatch(/average.*never ends/);
  });

  it("does not mistake shuffling and sorting once for it", () => {
    const code = "def f(a):\n    random.shuffle(a)\n    b = sorted(a)\n    return b\n";
    expect(analyzeCode({ code, language: "python" }).time.notation).toBe("O(n log n)");
  });
});

it("gives the new notations sensible sizes and colours", () => {
  expect(growthValue("O(α(n))", 1000)).toBe(1);
  expect(growthValue("O(n α(n))", 1000)).toBe(1000);
  expect(growthValue("O(n · n!)", 10)).toBeGreaterThan(growthValue("O(n!)", 10));
  expect(tierFromNotation("O(α(n))")).toBe("optimal");
  expect(tierFromNotation("O(n α(n))")).toBe("good");
});

describe("calls inside a loop or if test", () => {
  it.each([
    ["javascript", "function f(a) { for (const x of a) { if (isOk(x)) { for (const y of a) { g += y; } } } }"],
    ["java", "static void f(int[] a) { for (int x : a) { if (isOk(x)) { for (int y : a) { g += y; } } } }"],
    ["go", "func f(a []int) {\n\tfor _, x := range a {\n\t\tif isOk(x) {\n\t\t\tfor _, y := range a {\n\t\t\t\tg += y\n\t\t\t}\n\t\t}\n\t}\n}"],
  ])("are not read as new functions (%s)", (language, code) => {
    expect(analyzeCode({ code, language }).time.notation).toBe("O(n²)");
    expect(timeOfFunction(code, language, "isOk")).toBeNull();
  });
});
