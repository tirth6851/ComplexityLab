import { describe, expect, it } from "vitest";
import { analyzeCode } from "@/lib/analysis/engine";
import { growthValue } from "@/lib/analysis/growth";
import { sameNotation } from "@/lib/complexity";

/** Ordinary code that sits close to a special rule and must not trigger it. */
const NEAR_MISSES: [name: string, language: string, time: string[], code: string][] = [
  ["grid search over four directions", "python", ["O(n·m)"], "DIRS4 = [(0,1),(1,0),(0,-1),(-1,0)]\ndef dfs(g, x, y):\n    if x < 0 or y < 0 or x >= len(g) or y >= len(g[0]) or g[x][y] == 0:\n        return\n    g[x][y] = 0\n    for dr, dc in DIRS4:\n        dfs(g, x + dr, y + dc)"],
  ["walk over 26 children", "java", ["O(n)"], "class T { static void walk(Node node) { if (node == null) return; for (int i = 0; i < 26; i++) { walk(node.kids[i]); } } }"],
  ["insert into a child", "java", ["O(n)"], "class Trie { Trie[] kids = new Trie[26]; void insert(String w, int i) { if (i == w.length()) return; int c = w.charAt(i) - 'a'; if (kids[c] == null) kids[c] = new Trie(); kids[c].insert(w, i + 1); } }"],
  ["add to a subtree", "python", ["O(n)"], "class Tree:\n    def __init__(self, v):\n        self.v = v\n        self.lo = None\n        self.hi = None\n    def add(self, v):\n        if v < self.v:\n            if self.lo is None:\n                self.lo = Tree(v)\n            else:\n                self.lo.add(v)\n        elif self.hi is None:\n            self.hi = Tree(v)\n        else:\n            self.hi.add(v)"],
  ["quicksort called through its class", "java", ["O(n log n)"], "class QS { static void sort(int[] a, int lo, int hi) { if (lo >= hi) return; int pivot = a[hi]; int i = lo; for (int j = lo; j < hi; j++) { if (a[j] < pivot) { int t = a[i]; a[i] = a[j]; a[j] = t; i++; } } int t = a[i]; a[i] = a[hi]; a[hi] = t; QS.sort(a, lo, i - 1); QS.sort(a, i + 1, hi); } }"],
  ["first match after skipping", "python", ["O(n)"], "def first(a):\n    for x in a:\n        if x <= 0:\n            continue\n        print(x)\n        break"],
  ["table rounded up to a power of two", "python", ["O(n)"], "def f(a):\n    size = 1 << len(a).bit_length()\n    t = 0\n    for i in range(size):\n        t += i\n    return t"],
  ["accumulator that doubles", "python", ["O(n)"], "def f(n, acc):\n    if n == 0:\n        return acc\n    return f(n - 1, acc * 2)"],
  ["parity flag passed along", "python", ["O(n)"], "def solve(a, i, mine):\n    if i == len(a):\n        return 0\n    mine = i % 2 == 0\n    return a[i] + solve(a, i + 1, mine)"],
  ["base case that loops over the other list", "cpp", ["O(n)"], "int f(vector<int>& a, vector<int>& b) { if (a.size() == 1) { int t = 0; for (int x : b) { t += x; } return t; } return 0; }"],
  ["iterator argument", "cpp", ["O(n)"], "int f(vector<int>::iterator it, vector<int>::iterator end) { if (it == end) return 0; return *it + f(it + 1, end); }"],
  ["counter used as a start", "python", ["O(n²)"], "def f(a):\n    seen = [0] * len(a)\n    t = 0\n    for i in range(len(a)):\n        seen[i] += 1\n        for j in range(seen[i], len(a)):\n            t += a[j]\n    return t"],
  ["heapsort with its own heapify", "python", ["O(n log n)"], "def heapify(a, n, i):\n    largest = i\n    l = 2 * i + 1\n    r = 2 * i + 2\n    if l < n and a[l] > a[largest]:\n        largest = l\n    if r < n and a[r] > a[largest]:\n        largest = r\n    if largest != i:\n        a[i], a[largest] = a[largest], a[i]\n        heapify(a, n, largest)\n\ndef heap_sort(a):\n    n = len(a)\n    for i in range(n // 2 - 1, -1, -1):\n        heapify(a, n, i)\n    for i in range(n - 1, 0, -1):\n        a[0], a[i] = a[i], a[0]\n        heapify(a, i, 0)"],
  ["subset sum that stops early", "java", ["O(2ⁿ)"], "class S { static boolean can(int[] a, int i, int s) { if (s == 0) return true; if (i == a.length) return false; if (can(a, i + 1, s - a[i])) { return true; } return can(a, i + 1, s); } }"],
  ["pairs inside groups", "python", ["O(n²)"], "def f(words):\n    groups = {}\n    for w in words:\n        groups.setdefault(w[0], []).append(w)\n    c = 0\n    for g in groups.values():\n        for a in g:\n            for b in g:\n                c += a < b\n    return c"],
  ["merge sort with a split helper", "python", ["O(n log n)"], "def split(a):\n    mid = len(a) // 2\n    return a[:mid], a[mid:]\n\ndef sort(a):\n    if len(a) < 2:\n        return a\n    l, r = split(a)\n    l = sort(l)\n    r = sort(r)\n    out = []\n    i = j = 0\n    while i < len(l) and j < len(r):\n        if l[i] < r[j]:\n            out.append(l[i])\n            i += 1\n        else:\n            out.append(r[j])\n            j += 1\n    return out + l[i:] + r[j:]"],
  ["recursive ternary search", "python", ["O(log n)"], "def ts(a, x, lo, hi):\n    if lo > hi:\n        return -1\n    third = (hi - lo) // 3\n    m1 = lo + third\n    m2 = hi - third\n    if a[m1] == x:\n        return m1\n    if a[m2] == x:\n        return m2\n    if x < a[m1]:\n        return ts(a, x, lo, m1 - 1)\n    if x > a[m2]:\n        return ts(a, x, m2 + 1, hi)\n    return ts(a, x, m1 + 1, m2 - 1)"],
  ["stack class wrapping a list", "javascript", ["O(1)"], "class Stack {\n  constructor() { this.items = []; }\n  push(x) { this.items.push(x); }\n  pop() { return this.items.pop(); }\n}"],
];

describe("code close to a special rule", () => {
  it.each(NEAR_MISSES)("%s (%s)", (_, language, time, code) => {
    expect(time).toContain(analyzeCode({ code, language }).time.notation);
  });
});

describe("repetitive input built to slow the rules down", () => {
  const fill = (piece: string) => piece.repeat(Math.ceil(100_000 / piece.length));
  it.each([
    ["nested base cases", "javascript", fill("if(n<2){for(;;){}return ;")],
    ["open brackets", "go", fill("g[")],
    ["open brackets in Python", "python", fill("g[")],
    ["vector declarations", "cpp", fill("vector<int> a ")],
    ["assignments", "python", `def f(n):\n  ${fill("a=")}`],
    ["pushes", "javascript", `function f(n){ if(n<2) return 1; ${fill("push ")} return f(n-1)+f(n-1); }`],
    ["indented blanks", "python", `if n < 2:\n${" ".repeat(100_000)}`],
  ])("%s", (_, language, code) => {
    const started = performance.now();
    analyzeCode({ code, language });
    expect(performance.now() - started).toBeLessThan(4_000);
  }, 20_000);
});

describe("notations with several parts", () => {
  it("keeps the exponential when a high power stands in front", () => {
    expect(growthValue("O(n⁴ · 2ⁿ)", 10)).toBeCloseTo(1e4 * 1024, -2);
    expect(growthValue("O(n^12.29)", 10)).toBeCloseTo(10 ** 12.29, -9);
  });

  it("matches different spellings", () => {
    expect(sameNotation("O(n · 2ⁿ)", "O(2^n * n)")).toBe(true);
    expect(sameNotation("O(n^2.81)", "O(n^2.807)")).toBe(true);
    expect(sameNotation("O(n · 2ⁿ)", "O(2ⁿ)")).toBe(false);
  });
});

describe("code pasted with the wrong language selected", () => {
  const JS = "function f(a) {\n  for (const x of a) {\n    g(x);\n  }\n}";
  const PY = "def f(a):\n    for x in a:\n        print(x)";
  it.each([
    [JS, "python", true],
    [PY, "javascript", true],
    [PY, "python", false],
  ])("doubts the answer only when they differ", (code, language, doubtful) => {
    const result = analyzeCode({ code, language });
    expect(result.confidence < 0.8).toBe(doubtful);
    expect(/check that setting/.test(result.notes.join(" "))).toBe(doubtful);
  });
});
