import { stripNoise } from "@/lib/analysis/engine";
import { splitTop } from "@/lib/analysis/parse";

/** What to pass for one parameter while its size n grows. */
export type InputKind =
  | "array"
  | "sorted"
  | "string"
  | "size"
  | "grid"
  | "tree"
  | "linked"
  | "graph"
  | "missing"
  | "zero"
  | "last"
  | "small"
  | "callback"
  | "omit";

export const INPUT_LABELS: Record<InputKind, string> = {
  array: "List of n numbers",
  sorted: "Sorted list of n numbers",
  string: "Text of n letters",
  size: "The number n",
  grid: "Grid of n by n",
  tree: "Balanced tree of n nodes",
  linked: "Linked list of n nodes",
  graph: "Graph of n nodes",
  missing: "A value that is not there (-1)",
  zero: "First index (0)",
  last: "Last index (n - 1)",
  small: "A small fixed number (3)",
  callback: "A simple function",
  omit: "Nothing",
};

/** Kinds whose size follows n. At least one is needed to see any growth. */
export const GROWING: ReadonlySet<InputKind> = new Set<InputKind>([
  "array",
  "sorted",
  "string",
  "size",
  "grid",
  "tree",
  "linked",
  "graph",
]);

export interface Runnable {
  name: string;
  params: { name: string; kind: InputKind }[];
}

function guess(param: string, name: string, body: string, position: number): InputKind {
  if (param.includes("=")) return "omit";
  // Destructured or half-typed parameters have no plain name to look for.
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) return "size";
  const uses = (pattern: string) =>
    new RegExp(`(?:^|[^\\w$.])${name.replace(/[$]/g, "\\$&")}${pattern}`).test(body);
  if (/^(?:root|tree)$/i.test(name) || uses("\\.(?:left|right)\\b")) return "tree";
  if (/^(?:head|list1|list2)$/i.test(name) || uses("\\.next\\b")) return "linked";
  if (/graph|^adj/i.test(name)) return "graph";
  if (/^(?:cb|callback|fn|func|compare|comparator|predicate)$/i.test(name) || uses("\\s*\\(")) {
    return "callback";
  }
  if (/grid|matrix|board/i.test(name) || uses("\\[[^\\]\\n]+\\]\\s*\\[")) return "grid";
  if (
    /^(?:s|t|str\w*|text|word|sentence|haystack|needle|pattern)$/i.test(name) ||
    uses("\\.(?:charAt|charCodeAt|split|toLowerCase|toUpperCase|substring|trim|replace)\\b")
  ) {
    return "string";
  }
  if (
    uses("(?:\\s*\\[|\\.(?:length|map|filter|forEach|reduce|slice|sort|push|pop|includes|indexOf)\\b)") ||
    new RegExp(`(?:of|\\.\\.\\.)\\s*${name}\\b`).test(body) ||
    /^(?:arr\w*|array|nums?s|numbers|list|items|values|data|a|xs)$/i.test(name)
  ) {
    const searches = /\bmid\w*\b|binary/i.test(body) && !/slice|merge|sort\w*\s*\(/i.test(body);
    return searches || /^sorted/i.test(name) ? "sorted" : "array";
  }
  if (/target|^key$|^val(?:ue)?$|goal|search/i.test(name)) return "missing";
  if (position > 0 && /^(?:lo|low|left|l|start|from|i|index|idx|first|begin)$/i.test(name)) return "zero";
  if (position > 0 && /^(?:hi|high|right|r|end|to|j|last)$/i.test(name)) return "last";
  if (position > 0 && /^k$/i.test(name)) return "small";
  return "size";
}

/** Functions at the top level of a JavaScript snippet, with a first guess at their inputs. */
export function findRunnable(code: string): Runnable[] {
  const clean = stripNoise(code, "javascript");
  const depth = new Int32Array(clean.length + 1);
  for (let i = 0; i < clean.length; i++) {
    depth[i + 1] = depth[i] + ("([{".includes(clean[i]) ? 1 : ")]}".includes(clean[i]) ? -1 : 0);
  }
  const found: Runnable[] = [];
  const re =
    /\bfunction\s*([\w$]+)\s*\(|\b(?:const|let|var)\s+([\w$]+)\s*=\s*(?:function\b\s*[\w$]*\s*\(|\(|([\w$]+)\s*=>)/g;
  const starts: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) && found.length < 20) {
    if (depth[m.index] !== 0) continue;
    let params = m[3] ?? "";
    if (!m[3]) {
      const open = m.index + m[0].length;
      let close = open;
      while (close < clean.length && depth[close + 1] >= depth[open]) close++;
      params = clean.slice(open, close);
      const isArrow = m[2] && !/function/.test(m[0]);
      if (isArrow && !/^\)\s*=>/.test(clean.slice(close, close + 20))) continue;
    }
    starts.push(m.index);
    found.push({
      name: m[1] ?? m[2],
      params: splitTop(params).map((p) => ({ name: p, kind: "size" as InputKind })),
    });
  }
  return found.map((fn, i) => {
    const body = clean.slice(starts[i], starts[i + 1]);
    return {
      name: fn.name,
      params: fn.params.map(({ name: raw }, position) => {
        const name = raw.match(/[\w$]+/)?.[0] ?? raw;
        return { name, kind: guess(raw, name, body, position) };
      }),
    };
  });
}

/** True when a top-level cache or list survives from one call to the next. */
export function keepsState(code: string): boolean {
  return /^(?:const|let|var)\s+[\w$]+\s*=\s*(?:\[\s*\]|\{\s*\}|new (?:Weak)?(?:Map|Set)\b)/m.test(
    stripNoise(code, "javascript"),
  );
}

/** The function people most likely mean: the one no other function calls. */
export function mainFunction(code: string, fns: Runnable[]): string | undefined {
  const calls = (name: string) =>
    (code.match(new RegExp(`(?:^|[^\\w$.])${name.replace(/[$]/g, "\\$&")}\\s*\\(`, "g")) ?? []).length;
  const bodies = [...fns].reverse();
  return (bodies.find((fn) => fn.params.length > 0 && calls(fn.name) <= 1) ?? bodies.find((fn) => fn.params.length > 0))
    ?.name;
}
