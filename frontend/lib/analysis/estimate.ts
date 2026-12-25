import {
  EXP,
  ALPHA,
  DIGITS,
  FACT,
  GRAPH,
  LIN,
  LOG,
  NLOGN,
  SHUFFLES,
  ONE,
  SQRT,
  isOne,
  maxCost,
  mul,
  type Cost,
} from "./cost";
import { parseProgram, splitTop, type Fn, type Loop, type Region } from "./parse";

export interface Estimate {
  /** Replaces the usual explanation of the time when a known pattern needs its own. */
  reason?: string;
  time: Cost;
  space: Cost;
  loopDepth: number;
  recursive: boolean;
  /** What was recognised, in reading order. */
  notes: string[];
  /** Reasons the answer may be wrong. Empty means every pattern was recognised. */
  doubts: string[];
}

/* ------------------------- Names and values ------------------------- */

const HALF = /(?:::\s*2\b|\/\/?\s*2\b|>>>?\s*1\b|\*\s*0\.5\b)/;
/** Every other item of a list, as in [x for i, x in enumerate(a) if i % 2 == 0]. */
const EVERY_OTHER = /(?:\bfilter\b|\bfor\b)[^\n]*%\s*2\s*={2,3}\s*[01]\b/;
const BIT_COUNT = /bit_length|log|clz|[Pp]owerOf|LeadingZeros|bits\.Len/;
const SHRINK = /(?:::\s*2\b|\/\/?\s*(?:[2-9]|10)\b|>>>?\s*\d)/;
const HASH_VALUE =
  /^(?:\{|(?:collections\.)?(?:set|dict|defaultdict|Counter|OrderedDict)\s*\(|new (?:Weak)?(?:Set|Map)\b|new \w*Hash\w*|(?:std::collections::)?Hash(?:Set|Map)|make\s*\(\s*map|map\[)/;
const HASH_NAME = /(?:set|seen|visited|memo|cache|map|dict|freq|counts?|lookup)$/i;
const CONST_NAME = /^(?:[A-Z][A-Z0-9_]+|dirs?|directions?|moves|deltas|vowels|offsets)$/;
/** 2 * i + 1 and friends: the children of slot i in a heap. */
const CHILD_SLOT = /^\(?(?:2 ?\* ?\w+|\w+ ?\* ?2|\w+ ?<< ?1)\)?(?: ?[+|] ?[12])?$/;
const POWER_OF_TWO = /<<\s*[A-Za-z(]|\b2\s*\*\*\s*[A-Za-z(]|pow\s*\(\s*2\b/;
const NUMBER = /^-?[\d_.]+(?:[eE]\d+)?[uifl]?\w{0,4}$/;
const IDENT = /[A-Za-z_$][\w$]*/g;

const escape = (name: string) => name.replace(/[$]/g, "\\$&");

class Names {
  private values = new Map<string, string[]>();
  private hashes = new Set<string>();
  readonly heaps = new Set<string>();
  readonly linkedLists = new Set<string>();
  /** Tree-based maps and sets, where every operation costs O(log n). */
  readonly ordered = new Set<string>();
  readonly shrunk = new Set<string>();
  /** Slots further down a heap, about twice as far along. */
  readonly doubled = new Set<string>();
  /** A third (or less) of a range: calls that leave it out keep the rest. */
  readonly parts = new Map<string, number>();

  constructor(
    private code: string,
    readonly params: Set<string>,
    /** A bare snippet: "n = 10" or "arr = [1, 2, 3]" stands in for the input. */
    private snippet: boolean,
  ) {
    for (const m of code.matchAll(
      /(?<![\w$])([A-Za-z_$][\w$]*)[ ]?(?::[^=\n;(){}]{1,60})?:?=(?![=>])[ ]?([^\n;]{0,200})/g,
    )) {
      const [first = "", ...more] = splitTop(m[2]);
      this.add(m[1], first);
      for (const part of more) {
        const next = /^([A-Za-z_$][\w$]*) ?=(?![=>]) ?(.+)$/.exec(part);
        if (next) this.add(next[1], next[2]);
      }
    }
    for (const m of code.matchAll(/^[^\S\n]*(?:let |const |var )?\(?((?:mut )?\w+(?:, ?(?:mut )?\w+)+)\)? ?:?= ?([^\n;]{1,200})/gm)) {
      const names = splitTop(m[1].replace(/mut /g, ""));
      const values = splitTop(m[2].replace(/^\((.*)\)$/, "$1"));
      if (names.length === values.length) names.forEach((name, i) => this.add(name, values[i], true));
    }
    for (const m of code.matchAll(/\b(?:unordered_(?:map|set)|HashMap|HashSet|Map|Set)<[^;(){}\n]{0,80}>\s*&?\s*(\w+)/g)) {
      this.hashes.add(m[1]);
    }
    for (const m of code.matchAll(/\bLinkedList<[^;(){}\n]{0,80}>\s*(\w+)/g)) this.linkedLists.add(m[1]);
    for (const m of code.matchAll(/\b(?:priority_queue|PriorityQueue)<[^;(){}\n]{0,120}>\s*(\w+)/g)) {
      this.heaps.add(m[1]);
    }
    for (const m of code.matchAll(/(?:^|[^\w])(?:multi)?(?:map|set|TreeMap|TreeSet|SortedMap|BTreeMap|BTreeSet)<[^;(){}\n]{0,80}>\s*&?\s*(\w+)/g)) {
      this.ordered.add(m[1]);
      this.hashes.add(m[1]);
    }
    for (const [name, values] of this.values) {
      if (values.some((v) => /\bBTree(?:Map|Set)|\bTree(?:Map|Set)</.test(v))) {
        this.ordered.add(name);
        this.hashes.add(name);
      }
      if (values.some((v) => /BinaryHeap|PriorityQueue/.test(v))) this.heaps.add(name);
      if (values.some((v) => HASH_VALUE.test(v))) this.hashes.add(name);
      if (values.some((v) => (HALF.test(v) && !/^\w+\s*\[/.test(v)) || EVERY_OTHER.test(v))) this.shrunk.add(name);
    }
    // A list filled by a loop that moves two at a time is half as long.
    for (const m of code.matchAll(/(?:\+= ?2\) ?\{|, ?2 ?\) ?:)([^}]{0,400}?)(?<![\w$])([\w$]+)\.(?:push|append|add)\b/g)) {
      this.shrunk.add(m[2]);
    }
    // int sizes[] = {1, 2, 3}: a fixed list.
    for (const m of code.matchAll(/(?<![\w$])(\w+)\[\d*\] ?= ?\{[^A-Za-z{}]*\}/g)) this.add(m[1], "[0]");
    for (const m of code.matchAll(/\bvector<[^;(){}\n]{1,60}>\s*([^;{}\n]{1,200});/g)) {
      for (const each of m[1].matchAll(/(\w+) ?\( ?\w+ ?(?:\/ ?2|>> ?1)/g)) this.shrunk.add(each[1]);
    }
    for (let round = 0; round < 3; round++) {
      for (const [name, values] of this.values) {
        if (values.some((v) => CHILD_SLOT.test(v) || this.doubled.has(v))) this.doubled.add(name);
      }
    }
    for (const [name, values] of this.values) {
      const part = values.map((v) => /\/\/? ?([3-9])\b/.exec(v)?.[1]).find((digit) => digit);
      if (part) this.parts.set(name, Number(part));
    }
    // Pieces cut at a midpoint are halves too: left = arr[:mid].
    for (const [name, values] of this.values) {
      if (values.some((v) => /[[(]/.test(v) && this.mentions(v, this.shrunk))) this.shrunk.add(name);
    }
  }

  private add(name: string, value: string, replace = false) {
    const list = this.values.get(name);
    if (list && !replace) list.push(value);
    else this.values.set(name, [value]);
  }

  valueOf(name: string): string | undefined {
    return this.values.get(name)?.[0];
  }

  mentions(text: string, names: Set<string>): boolean {
    return (text.match(IDENT) ?? []).some((name) => names.has(name));
  }

  isHash(name: string): boolean {
    if (this.hashes.has(name)) return true;
    const value = this.valueOf(name);
    if (value !== undefined && /^(?:\[|list\s*\(|new Array|new ArrayList|vec!)/.test(value)) return false;
    return HASH_NAME.test(name);
  }

  /** Union-find that hangs the smaller tree under the larger one. */
  joinsByRank(): boolean {
    return /(?:rank|size|sz|height|weight)\w*\[[^\]\n]+\] ?[<>]/i.test(this.code);
  }

  /** 1 << n, also through a variable. */
  isPowerOfTwo(text: string): boolean {
    const plain = text.trim();
    const value = /^\w+$/.test(plain) ? (this.valueOf(plain) ?? "") : plain;
    // 1 << (number of bits in n) is about n, not 2ⁿ.
    return POWER_OF_TWO.test(value) && !BIT_COUNT.test(value);
  }

  /** Bound taken from the largest value, as in a radix sort. */
  isLargestValue(text: string): boolean {
    return (text.match(IDENT) ?? []).some((name) => /\bmax\w*\b/i.test(this.valueOf(name) ?? ""));
  }

  /** Every item was put into exactly one of the lists in this collection. */
  splitsItems(name: string): boolean {
    const known = this.splitters.get(name);
    if (known !== undefined) return known;
    const v = escape(name);
    const found = new RegExp(
      `(?<![\\w$])${v}(?:\\[[^\\n]{1,60}?\\]|\\.(?:get|computeIfAbsent|setdefault|entry)\\([^\\n]{1,80}?\\))\\.(?:append|push\\w*|add|emplace_back)\\b|(?<![\\w$])${v}\\[([^\\]\\n]+)\\] ?= ?append\\( ?${v}\\[`,
    ).test(this.code);
    this.splitters.set(name, found);
    return found;
  }
  private splitters = new Map<string, boolean>();

  /** counts[x] += 1 for every item, so the counts add up to n. */
  isTally(name: string): boolean {
    return new RegExp(`(?<![\\w$])${escape(name)}\\[[^\\n]{1,40}?\\] ?(?:\\+= ?1\\b|\\+\\+)`).test(this.code);
  }

  private mutated(name: string): boolean {
    const v = escape(name);
    return (
      new RegExp(`\\b${v}\\s*(?:[-+*/%]=|\\+\\+|--|\\/\\/=|\\[[^\\n\\]]*\\] ?=(?!=|\\s*\\{))`).test(this.code) ||
      new RegExp(`\\b${v}\\.(?:append|push|add|insert|extend|unshift|offer|put|emplace|set)\\w*\\s*\\(`).test(this.code) ||
      new RegExp(`\\b${v} ?= ?append ?\\(`).test(this.code)
    );
  }

  /** A third of a range, and the borders worked out from it. */
  thirds(): Set<string> {
    const found = new Set(this.parts.keys());
    for (const [name, values] of this.values) if (values.some((v) => this.mentions(v, found))) found.add(name);
    return found;
  }

  /** Marks everything made by a helper that returns half-size pieces. */
  markHalves(helper: string) {
    for (const [name, values] of this.values) {
      if (values.some((v) => v.startsWith(`${helper}(`))) this.shrunk.add(name);
    }
    const several = new RegExp(`(?:^|\\n)[ \\t]*(?:const |let |var |auto )?[[(]?(\\w+(?:, ?\\w+){1,3})[\\])]? ?:?= ?${escape(helper)}\\(`, "g");
    for (const m of this.code.matchAll(several)) for (const name of m[1].split(/, ?/)) this.shrunk.add(name);
  }

  /** True when the expression cannot grow with the input. */
  isConst(expression: string, depth = 0): boolean {
    const text = expression.trim();
    if (!text || NUMBER.test(text) || /^(?:""|''|``)$/.test(text)) return true;
    if (/^[[({][^A-Za-z]*[\])}]$/.test(text) || /^new \w+\[\] ?\{[^A-Za-z]*\}$/.test(text)) return true;
    if (/^\[\s*[[(]/.test(text) && !/ for /.test(text) && !/\blen\b/.test(text)) return true;
    // min(n, 3) and items[-7:] stay small however large the input is.
    const smallest = /^(?:Math\.|std::)?min\s*\((.*)\)$/.exec(text);
    if (smallest && depth < 3) return splitTop(smallest[1]).some((part) => this.isConst(part, depth + 1));
    if (this.isShortSlice(text)) return true;
    // A list written out item by item has a fixed length.
    if (/^\[[^[\]]*\]$/.test(text) && !/\.\.\.| for |:|\*/.test(text)) return true;
    if (depth > 3 || /[([]/.test(text)) return false;
    return (text.match(IDENT) ?? []).every((name) => {
      if (CONST_NAME.test(name)) return true;
      if (this.snippet || this.params.has(name) || this.mutated(name)) return false;
      const values = this.values.get(name);
      return values?.length === 1 && this.isConst(values[0], depth + 1);
    });
  }

  /** items[:40], items[-7:], items[i:i + 3] and the JavaScript equivalents. */
  isShortSlice(text: string): boolean {
    const m =
      /\w\]?\[([^[\]\n]*):([^[\]\n:]*)\]$/.exec(text) ??
      /\.(?:slice|substring|substr)\s*\(\s*([^(),\n]*)(?:,\s*([^(),\n]*))?\)$/.exec(text);
    if (!m) return false;
    const from = m[1].trim();
    const to = (m[2] ?? "").trim();
    const small = (value: string) => /^\d+$/.test(value) || this.small.has(value);
    if (/^-\d+$/.test(from)) return true;
    if (/^0?$/.test(from)) return small(to);
    // items[i + 1:i + 8]
    const near = /^(\w+) ?\+ ?\d+$/.exec(from)?.[1];
    if (near && new RegExp(`^${near} ?\\+ ?\\d+$`).test(to)) return true;
    const ahead = to.startsWith(from) ? /^\s*\+\s*(\w+)$/.exec(to.slice(from.length))?.[1] : undefined;
    const behind = to && from.startsWith(to) ? /^\s*-\s*(\w+)$/.exec(from.slice(to.length))?.[1] : undefined;
    const width = ahead ?? behind;
    return !!width && small(width);
  }

  /** Indexing a constant table bounds the index by the table's length. */
  indexesFixedTable(variable: string, body: string): boolean {
    const table = new RegExp(`\\b([A-Z][A-Z0-9_]+)\\[ ?${escape(variable)} ?\\]`).exec(body)?.[1];
    return !!table && /^\[[^[\]]*\]$/.test(this.valueOf(table) ?? "");
  }

  /** A counter such as int[26] or [0] * 26 never grows. */
  isFixed(name: string): boolean {
    const v = escape(name);
    return (
      new RegExp(`\\barray<[^;(){}\\n]{1,60}, ?\\d+ ?> ?${v}\\b|\\b(?:int|long|bool|char|double|float|auto) ${v} ?\\[ ?\\d+ ?\\]`).test(this.code) ||
      /^(?:\[[^[\]]*\] ?\* ?\d+$|new \w+ ?\[ ?\d+ ?\]|(?:new )?Array ?\( ?\d+ ?\)|\[[^;\]]*; ?\d+ ?\]|\[\d+\]\w+)/.test(this.valueOf(name) ?? "")
    );
  }

  /** Loop variables that only ever take a few values. */
  readonly small = new Set<string>();

  /** The input a bound stands for: len(nums), n and nums.length are all "nums". */
  dimOf(expression: string): string | null {
    let text = expression
      // enumerate(b, start=1), and len(a) - k + 1 where k is only taken off.
      .replace(/,\s*(?:start\s*=\s*)?\d+\s*\)/g, ")")
      .replace(/^(.*(?:\blen\s*\(|\.(?:length|size|len)\b).*?)\s-\s*[A-Za-z_]\w*/, "$1")
      .replace(/\.(?:length|size|len|iter|into_iter|chars|rev|enumerate|copied|cloned)\b(?:\(\))?/g, "")
      .replace(/\b(?:enumerate|reversed|sorted|len|list|int|static_cast<\w+>)\s*\(/g, "(")
      .replace(/[-+]\s*\d+/g, "")
      .replace(/[()&\s]/g, "");
    for (let i = 0; i < 3; i++) {
      const value = this.valueOf(text);
      if (!value || !/len|size|length|^\[\](?:rune|byte)\(/.test(value)) break;
      const next = this.stripLength(value.replace(/^\[\](?:rune|byte)/, ""));
      if (next === text) break;
      text = next;
    }
    return /^[\w$]+(?:\[0\])?$/.test(text) && this.params.has(text.replace("[0]", "")) ? text : null;
  }

  private stripLength(value: string): string {
    return value
      .replace(/\.(?:length|size|len)\b(?:\(\))?/g, "")
      .replace(/\blen\s*\(/g, "(")
      .replace(/[-+]\s*\d+/g, "")
      .replace(/[()&\s]/g, "");
  }
}

/* ------------------------------ Loops ------------------------------- */

interface Iterations {
  cost: Cost;
  /** Variables the loop itself sets on every pass. */
  sets: string[];
  /** Names in the test of a while loop, which change from pass to pass. */
  varies?: string[];
  /** Expression that limits the loop, when there is one. */
  bound?: string;
  /** Variable that is multiplied or divided each pass. */
  scaled?: string;
  start?: string;
  /** Variable used as the step size. */
  step?: string;
  /** Loop whose progress carries over between passes of the loop around it. */
  carries?: boolean;
  /** Walks the items of a collection rather than a range of numbers. */
  items?: boolean;
  /** Loop that empties a queue or stack which its own body refills. */
  drains?: string;
  doubt?: string;
}

const LINKED = /(?:\.|->)\s*(?:next|prev|parent|left|right|as_ref|take)\b/;

function rangeIterations(args: string[], names: Names, sets: string[]): Iterations {
  const [start, stop] = args.length > 1 ? args : ["0", args[0] ?? ""];
  const step = args[2];
  if (names.isPowerOfTwo(stop)) return { cost: EXP, sets };
  if (/\*\*\s*(?:0\.5|\(1\s*\/\s*2\))|sqrt/.test(stop)) return { cost: SQRT, sets };
  const down = step?.startsWith("-");
  const bound = down ? start : stop;
  if (names.isConst(bound) && names.isConst(start)) return { cost: ONE, sets };
  const offset = new RegExp(`^(?:min\\s*\\()?\\s*${start.replace(/[^\w]/g, "\\$&")}\\s*\\+\\s*\\d+\\b`);
  if (/^[\w$]+$/.test(start) && !NUMBER.test(start) && offset.test(stop)) return { cost: ONE, sets };
  return {
    cost: { ...LIN, dim: names.dimOf(bound) },
    sets,
    bound: down ? start : /^\d*$|\[/.test(start) ? stop : `${start} ${stop}`,
    step: step && /^[A-Za-z_]\w*$/.test(step) ? step : undefined,
  };
}

function eachIterations(iterable: string, names: Names, sets: string[]): Iterations {
  const text = iterable.trim();
  const range = /^\(?\s*range\s*\((.*)\)\s*\)?$/.exec(text.replace(/^(?:reversed|list)\s*\((.*)\)$/, "$1"));
  if (range) return rangeIterations(splitTop(range[1]), names, sets);
  if (/\bpermutations\s*\(/.test(text)) return { cost: FACT, sets };
  if (/\bcombinations\s*\([^,]+,\s*2\s*\)/.test(text)) return { cost: { ...LIN, p: 2 }, sets };
  const plain = text.replace(/^(?:&\s*(?:mut\s+)?|\*)/, "").replace(/\.(?:iter|into_iter)\(\)$/, "");
  if (names.isConst(plain)) return { cost: ONE, sets };
  return { cost: { ...LIN, dim: names.dimOf(plain) }, sets, bound: plain, items: true };
}

/** How a variable changes inside a loop body. */
function change(name: string, body: string, names: Names) {
  const v = escape(name);
  const has = (pattern: string) => new RegExp(pattern).test(body);
  const assigned = [...body.matchAll(new RegExp(`(?:^|[^\\w$.])${v} ?=(?!=) ?([^\\n;]{0,120})`, "g"))].map((m) => m[1]);
  const scaled =
    has(`\\b${v} ?(?:\\*=|\\/\\/?=|>>>?=|<<=) ?\\w`) ||
    assigned.some(
      (value) =>
        new RegExp(`\\b${v}\\b`).test(value) &&
        (SHRINK.test(value) || new RegExp(`\\b${v} ?(?:\\*|<<) ?\\d`).test(value)),
    ) ||
    assigned.some((value) => names.doubled.has(value.trim()) && value.trim() !== name);
  const divided = has(`\\b${v} ?, ?\\w+ ?= ?divmod ?\\( ?${v} ?, ?\\d`);
  const stepped =
    has(`\\b${v}(?:\\[[^\\n]{0,60}\\])* ?(?:\\+=|-=|\\+\\+|--)`) ||
    has(`(?:\\+\\+|--)${v}\\b`) ||
    assigned.some((value) => new RegExp(`\\b${v} ?[-+] ?\\w`).test(value)) ||
    // "i = j" after j has run ahead.
    assigned.some((value) => {
      const ahead = /^([A-Za-z_]\w*)(?: ?\+ ?1)?$/.exec(value.trim())?.[1];
      return !!ahead && has(`\\b${escape(ahead)} ?(?:\\+= ?1|\\+\\+)`);
    });
  const removed =
    has(`\\b${v}(?:\\[[^\\n]{0,60}\\])*\\.(?:pop\\w*|remove|delete|erase|discard|shift|poll\\w*|dequeue)\\b`) ||
    has(`\\bheappop ?\\( ?${v}\\b`) ||
    has(`\\bdel ${v}\\[`) ||
    has(`\\b${v} ?= ?${v}\\[`);
  const linked = assigned.some((value) => LINKED.test(value));
  const toMiddle = assigned.some((value) => names.mentions(value, names.shrunk) || HALF.test(value));
  return { scaled: scaled || divided, stepped, removed, linked, toMiddle };
}

/** "Shuffle until it happens to be sorted", as in bogosort. */
function shufflesUntilSorted(text: string): boolean {
  return (
    /shuffle\w*\s*\(/i.test(text) &&
    /sorted|in_?order|\[ ?(\w+) ?\] ?>=? ?\w+\[ ?\1 ?\+ ?1 ?\]|\[ ?(\w+) ?- ?1 ?\] ?>=? ?\w+\[ ?\2 ?\]/i.test(text)
  );
}

/** Climbing parent[x] to the root of a union-find tree. */
function climb(condition: string, body: string, names: Names): Cost | null {
  const step = /(?:^|[^\w.])(\w+) ?= ?([\w.]+)\[ ?\1 ?\]/.exec(body);
  if (!step || !new RegExp(`\\b${step[1]}\\b`).test(condition)) return null;
  const [, node, parents] = step;
  const root = new RegExp(`${escape(parents)}\\[ ?${node} ?\\] ?!==? ?${node}\\b|\\b${node} ?!==? ?${escape(parents)}\\[ ?${node} ?\\]`);
  if (!root.test(condition)) return null;
  const compresses = new RegExp(`${escape(parents)}\\[ ?${node} ?\\] ?=(?!=)`).test(body);
  return unionFindCost(compresses, names.joinsByRank());
}

function unionFindCost(compresses: boolean, byRank: boolean): Cost {
  if (compresses && byRank) return ALPHA;
  return compresses || byRank ? LOG : LIN;
}

function whileIterations(condition: string, body: string, names: Names): Iterations {
  if (shufflesUntilSorted(`${condition}\n${body}`)) return { cost: SHUFFLES, sets: [] };
  const climbed = climb(condition, body, names);
  if (climbed) return { cost: climbed, sets: [] };
  const forever = /^\(?\s*(?:true|True|1)?\s*\)?$/.test(condition);
  const text = forever ? body.slice(0, 2000) : condition;
  const candidates = [...new Set(text.match(IDENT) ?? [])].slice(0, 30);
  const changes = candidates.map((name) => ({ name, ...change(name, body, names) }));

  const drained = changes.find((c) => c.removed && !names.isHash(c.name));
  if (drained) {
    const refilled = REFILLS(drained.name).test(body);
    return {
      cost: { ...LIN, dim: null },
      sets: [],
      carries: true,
      drains: refilled ? drained.name : undefined,
    };
  }
  // while (attempt < MAX_TRIES) attempt++
  const capped = /^\(?\s*(\w+) ?<=? ?([^&|()]+?)\s*\)?$/.exec(condition);
  if (
    capped &&
    changes.some((c) => c.name === capped[1] && (c.stepped || c.scaled)) &&
    names.isConst(capped[2]) &&
    NUMBER.test(names.valueOf(capped[1]) ?? "")
  ) {
    return { cost: ONE, sets: [capped[1]] };
  }
  // The amount added doubles every time, or one bit is cleared every time.
  const doubling = /<=?/.test(condition) ? candidates.find((name) => new RegExp(`\\b${escape(name)} ?(?:\\*|<<)= ?\\d`).test(body)) : undefined;
  const clearsBit = candidates.some((name) => {
    const v = escape(name);
    return new RegExp(`\\b${v} ?&= ?\\(? ?${v} ?- ?1\\b|\\b${v} ?= ?${v} ?& ?\\(? ?${v} ?- ?1\\b|\\b${v} ?-= ?${v} ?& ?-`).test(body);
  });
  if (clearsBit || (doubling && !names.isLargestValue(condition))) return { cost: LOG, sets: [], scaled: doubling };
  // Gnome sort: the same position moves forward and back, so passes do not add up to n.
  const wanders = changes.find(({ name }) => {
    const v = escape(name);
    return (
      new RegExp(`\\b${v} ?(?:\\+\\+|\\+= ?1\\b)`).test(body) &&
      new RegExp(`\\b${v} ?(?:--|-= ?1\\b)`).test(body) &&
      new RegExp(`\\b${v} ?<`).test(condition)
    );
  });
  if (wanders && /\belse\b/.test(body) && changes.filter((c) => c.stepped).length === 1) {
    return { cost: { ...LIN, p: 2 }, sets: [] };
  }
  // 1 + 3 + 5 + … reaches n after about √n steps.
  const speedsUp = changes.some(({ name }) => {
    const by = new RegExp(`\\b${escape(name)} ?\\+= ?([A-Za-z_]\\w*)\\b`).exec(body)?.[1];
    return !!by && by !== name && new RegExp(`\\b${escape(by)} ?(?:\\+= ?\\d|\\+\\+)`).test(body);
  });
  if (speedsUp && !forever && /^[^&|]*</.test(condition)) return { cost: SQRT, sets: [] };
  const squared = /\b(\w+) ?\* ?\1 ?<=? ?\w/.test(condition);
  if (squared && changes.some((c) => c.stepped)) return { cost: SQRT, sets: [], varies: candidates };
  if (changes.filter((c) => c.toMiddle).length >= 1 && /mid|HALF/i.test(body) === false) {
    const middle = changes.find((c) => c.toMiddle && !c.stepped);
    if (middle) return { cost: LOG, sets: [], scaled: middle.name };
  }
  if (changes.some((c) => c.toMiddle)) return { cost: LOG, sets: [] };
  const scaled = changes.find((c) => c.scaled);
  if (scaled) {
    return { cost: names.isLargestValue(condition) ? DIGITS : LOG, sets: [], scaled: scaled.name };
  }
  // Euclid's algorithm: the remainder is assigned back, not just tested.
  const isEuclid = (name: string) =>
    new RegExp(`=(?!=)[^\\n;=]*% ?${escape(name)}\\b`).test(body) &&
    new RegExp(`(?:^|[^\\w$.])${escape(name)}(?: ?, ?\\w+)* ?=(?!=)`).test(body);
  if (candidates.some(isEuclid)) {
    return { cost: LOG, sets: [] };
  }
  if (changes.some((c) => c.stepped || c.removed || c.linked)) {
    return {
      cost: { ...LIN, dim: forever ? null : names.dimOf(condition.split(/<=?|>=?|!=/).pop() ?? "") },
      sets: [],
      carries: true,
      bound: condition,
      doubt: forever ? "a loop with no visible end condition" : undefined,
    };
  }
  return { cost: LIN, sets: [], doubt: "a while loop whose progress I could not follow" };
}

function countedIterations(header: string, body: string, names: Names): Iterations {
  const [init = "", condition = "", update = ""] = header.split(";");
  const variable = /([A-Za-z_$][\w$]*)\s*:?=/.exec(init)?.[1];
  if (!variable) return whileIterations(condition, `${update}\n${body}`, names);
  const v = escape(variable);
  const start = init.slice(init.indexOf("=") + 1).split(",")[0].trim();
  const sets = [variable];
  const how = change(variable, update || body, names);
  if (how.scaled) return { cost: names.isLargestValue(condition) ? DIGITS : LOG, sets, scaled: variable, bound: condition, start };
  if (how.linked) return { cost: LIN, sets };
  if (new RegExp(`\\b${v} ?\\* ?${v} ?<|sqrt`).test(condition)) return { cost: SQRT, sets };
  if (/<<\s*[A-Za-z(]/.test(condition)) return { cost: EXP, sets };
  const step = new RegExp(`\\b${v} ?\\+= ?([A-Za-z_]\\w*)`).exec(update)?.[1];
  const down = /--|-=/.test(update);
  const limit = down
    ? start
    : condition
        .split(/&&|\|\|/)[0]
        .replace(new RegExp(`\\b${v}\\b`), "")
        .replace(/[<>=!]+/g, " ")
        .trim();
  const offset = new RegExp(`(?:^|min ?\\( ?)${start.replace(/[^\w]/g, "\\$&")} ?\\+ ?\\d+\\b`);
  if (/^[A-Za-z_]\w*$/.test(start) && offset.test(limit)) return { cost: ONE, sets };
  if (names.isPowerOfTwo(limit)) return { cost: EXP, sets };
  if (names.isConst(limit) && names.isConst(start)) return { cost: ONE, sets };
  const width = /^[A-Za-z_]\w*$/.test(start)
    ? new RegExp(`> ?=? ?${escape(start)} ?- ?(\\w+)`).exec(condition)?.[1]
    : undefined;
  if (down && width && names.isConst(width)) return { cost: ONE, sets };
  return {
    cost: { ...LIN, dim: names.dimOf(limit) },
    sets,
    bound: down || /^\d*$/.test(start) ? limit : `${start} ${limit}`,
    step: step && !names.isConst(step) ? step : undefined,
  };
}

const REFILLS = (name: string) => {
  const q = escape(name);
  return new RegExp(
    `\\b${q}\\.(?:append\\w*|push\\w*|add\\w*|offer\\w*|extend|enqueue)\\b|heappush ?\\( ?${q}\\b|\\b${q} ?= ?append ?\\( ?${q}\\b|\\b${q} ?\\+= ?\\[`,
  );
};

function iterationsOf(loop: Loop, names: Names, language: string): Iterations {
  const it = headerIterations(loop, names, language);
  if (it.sets.some((v) => names.indexesFixedTable(v, loop.body.text))) return { cost: ONE, sets: it.sets };
  if (it.drains || it.cost.p === 0) return it;
  // A queue walked by index or by iterator while the body adds to it.
  const live =
    /<\s*(?:len\s*\(\s*(\w+)\s*\)|(?:\(int\)\s*)?(\w+)\.(?:length|size|len)\b)/.exec(loop.header) ??
    /^for .+ (?:in|of) (\w+)\)?$/.exec(loop.header);
  const queue = live?.[1] ?? live?.[2];
  return queue && REFILLS(queue).test(loop.body.text)
    ? { ...it, cost: { ...LIN, dim: null }, carries: true, drains: queue }
    : it;
}

/** An unconditional break at the end means the loop runs once. */
function endsWithBreak(body: string, language: string): boolean {
  if (/\bcontinue\b/.test(body)) return false;
  if (language !== "python") return /(?:^|[;}])\s*break\s*;?\s*$/.test(body);
  const lines = body.trimEnd().split("\n");
  const last = /^(\s*)break$/.exec(lines[lines.length - 1]);
  return !!last && last[1] === /^\s*/.exec(lines[0])?.[0];
}

function headerIterations(loop: Loop, names: Names, language: string): Iterations {
  const { header } = loop;
  const body = loop.body.text;
  if (/^\s*return\b/.test(body) || endsWithBreak(body, language)) return { cost: ONE, sets: [] };
  if (header.startsWith("fold ")) return eachIterations(header.slice(5), names, []);
  if (header.startsWith("each ")) {
    const item = /^\s*\(?\s*([A-Za-z_$][\w$]*)[^=\n]{0,80}=>/.exec(body)?.[1];
    return eachIterations(header.slice(5), names, item ? [item] : []);
  }

  if (language === "python") {
    const each = /^(?:async )?for (.+?) in (.*)$/.exec(header);
    if (each) return eachIterations(each[2], names, each[1].match(IDENT) ?? []);
    return whileIterations(header.replace(/^while\s*/, ""), body, names);
  }
  if (language === "rust") {
    const each = /^for (.+?) in (.*)$/.exec(header);
    if (each) {
      const sets = each[1].match(IDENT) ?? [];
      const step = /\.step_by\((.*)\)$/.exec(each[2])?.[1];
      const plain = each[2].replace(/\.step_by\(.*\)$/, "").replace(/^\((.*)\)(?:\.rev\(\))?$/, "$1");
      const range = /^(.*?)\.\.=?(.*)$/.exec(plain);
      if (range) {
        return rangeIterations([range[1].replace(/^\((.*)\)$/, "$1"), range[2], ...(step ? [step] : [])], names, sets);
      }
      return eachIterations(plain, names, sets);
    }
    return whileIterations(header.replace(/^(?:while(?: let [^=]+=)?|loop)\s*/, ""), `${header}\n${body}`, names);
  }
  if (language === "go") {
    const text = header.replace(/^for\s*/, "");
    const each = /^(?:(.*?):?= )?range (.*)$/.exec(text);
    if (each) return eachIterations(each[2], names, each[1]?.match(IDENT) ?? []);
    if (text.includes(";")) return countedIterations(text, body, names);
    return whileIterations(text, body, names);
  }
  const inside = header.replace(/^\w+\s*\(/, "").replace(/\)$/, "");
  if (header.startsWith("while")) return whileIterations(inside, body, names);
  if (inside.includes(";")) return countedIterations(inside, body, names);
  const each = /^(.*?)(?: of | in |\s*:\s*)(.*)$/.exec(inside);
  if (each) {
    const variable = each[1].match(IDENT) ?? [];
    return eachIterations(each[2], names, variable.slice(-1));
  }
  return { cost: LIN, sets: [], doubt: "a loop header I could not read" };
}

/* ----------------------- Costs hidden in calls ---------------------- */

interface Hidden {
  cost: Cost;
  /** The first capture is what gets scanned or copied, when the pattern has one. */
  pattern: RegExp;
  note: string;
  allocates?: boolean;
  /** Free on sets and maps. */
  lookup?: boolean;
  only?: RegExp;
}

const PY = /^python$/;
const JS = /^(?:java|type)script$/;

const HIDDEN: Hidden[] = [
  { cost: { ...LIN, p: 2 }, pattern: /\bcombinations\s*\(\s*(\w+)\s*,\s*2\s*\)/, note: "There are about n²/2 pairs.", allocates: true, only: PY },
  { cost: FACT, pattern: /\bpermutations\s*\(\s*(\w+)\s*\)/, note: "There are n! orders.", only: PY },
  { cost: { ...LIN, p: 2 }, pattern: /\bsum\s*\(\s*(\w+)\s*,\s*\[\s*\]\s*\)/, note: "Adding lists with sum copies the result each time.", allocates: true, only: PY },
  { cost: NLOGN, pattern: /\bsorted\s*\(\s*([\w.]*)/, note: "Sorting costs O(n log n).", allocates: true },
  {
    cost: NLOGN,
    pattern: /(?:(?<![\w$])([\w$]+)(?:\([^()\n]*\))?)?\.(?:sort\w*|toSorted)\s*\(|\b(?:Arrays|Collections)\.sort\s*\(\s*(\w*)|\bsort\.\w+\s*\(\s*(\w*)|\b(?:std::)?(?:stable_)?q?sort\s*\(\s*(\w*)/,
    note: "Sorting costs O(n log n).",
  },
  { cost: LIN, pattern: /\b(?:sum|min|max|any|all)\s*\(\s*([\w.]+(?:\[[^\]\n]*\])?)\s*\)/, note: "sum, min or max on a list reads every item.", only: PY },
  { cost: LIN, pattern: /\b(?:not )?in ([A-Za-z_][\w.]*)(?!\s*[\w([.])/, note: "Checking whether a value is in a list can scan the whole list.", lookup: true, only: PY },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:index|count|remove)\s*\(\s*[^)\s]/, note: "index, count and remove scan the list.", lookup: true, only: PY },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:pop\(0\)|insert\s*\(\s*0\b)/, note: "Changing the front of a list shifts every other item.", only: PY },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\[[^[\]\n]*:[^[\]\n]*\]/, note: "Slicing copies the items.", allocates: true, only: PY },
  { cost: LIN, pattern: /\b(?:set|list|dict|tuple|Counter|deque|reversed|str)\s*\(\s*([A-Za-z_][\w.]*)\s*\)/, note: "Building a collection from another reads every item.", allocates: true, only: PY },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:copy|split)\s*\(|\.join\s*\(\s*([\w$]*)|(?<![\w$])([\w$]+)\.extend\s*\(/, note: "Copying or joining touches every item.", allocates: true, only: PY },
  { cost: LIN, pattern: /(?:^|[^\w\])])\[[^[\]\n]*\]\s*\*\s*\(?\s*([A-Za-z_][\w.]*(?:\([^()\n]*\))?)/, note: "A table as long as the input is created.", allocates: true, only: PY },
  { cost: LIN, pattern: /\binsort\w*\s*\(\s*([\w.]*)/, note: "insort finds the place quickly but still shifts every later item.", only: PY },
  { cost: LIN, pattern: /(\w+)\.(?:erase|insert)\s*\(\s*\1\.begin|\bstd::rotate\s*\(/, note: "Removing, inserting or rotating in a vector shifts the items after it.", only: /^cpp$/ },
  { cost: LIN, pattern: /\bheapify\s*\(\s*(\w*)/, note: "Building a heap costs O(n)." },
  { cost: LOG, pattern: /\bheap(?:push|pop|replace|pushpop)\s*\(|\bbisect\w*\s*\(|\bbinary_search\s*\(|\b(?:lower|upper)_bound\s*\(/, note: "Each heap operation or binary search costs O(log n)." },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:includes|indexOf|lastIndexOf)\s*\(/, note: "includes and indexOf can scan the whole array.", lookup: true, only: JS },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:slice|concat|join|split|toReversed)\s*\(|\bArray\.from\s*\(\s*([\w$]*)|\bObject\.(?:keys|values|entries)\s*\(\s*([\w$]*)|[[{]\s*\.\.\.([\w$]+)|new (?:Set|Map|Array)(?:<[^()\n]*>)?\s*\(\s*([A-Za-z_$][\w$]*)/, note: "Copying or converting touches every item.", allocates: true, only: JS },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:reverse|splice|unshift|fill)\s*\(|Math\.(?:max|min)\s*\(\s*\.\.\.([\w$]+)/, note: "This call touches every item.", only: JS },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:contains|indexOf)\s*\(/, note: "contains can scan the whole list.", lookup: true, only: /^(?:java|rust)$/ },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:remove|insert)\s*\(/, note: "Removing or inserting in the middle shifts the items after it.", lookup: true, only: /^rust$/ },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:remove|add)\s*\(\s*0\b/, note: "Changing the front of a list shifts every other item.", lookup: true, only: /^java$/ },
  { cost: LIN, pattern: /\bArrays\.(?:copyOf\w*|fill|stream|asList)\s*\(\s*(\w*)|\.(?:toCharArray|substring|toArray)\s*\(|new (?:\w+\.)*(?:Array|Linked)List<[^()\n]*>\s*\(\s*([A-Za-z_]\w*)/, note: "Copying touches every item.", allocates: true, only: /^java$/ },
  { cost: LIN, pattern: /\b(?:std::(?:ranges::)?(?:find|count|copy|fill|equal)|(?:std::)?(?:accumulate|(?:max|min)_element|reverse|(?:any|all|none)_of|(?:find|count|copy|remove)_if|iota|unique|transform|for_each))\s*\(\s*(?:(\w+)\.begin)?/, note: "This library call reads every item.", only: /^cpp$/ },
  { cost: LIN, pattern: /\.substr\s*\(|vector<[^;\n]{1,60}>\s+\w+\s*\(\s*([A-Za-z_][\w.]*)|\bstring \w+\s*\(\s*([A-Za-z_]\w*)/, note: "A table or copy as long as the input is created.", allocates: true, only: /^cpp$/ },
  { cost: LIN, pattern: /new \w+\[\s*([A-Za-z_][\w.]*)/, note: "A table as long as the input is created.", allocates: true, only: /^(?:java|cpp)$/ },
  { cost: LIN, pattern: /\bmake\s*\(\s*\[\][^,\n]*,(?: ?0 ?,)? ?([^)\n]*)|\bcopy\s*\(|\bstrings\.\w+\s*\(\s*(\w*)|\[\](?:rune|byte)\s*\(/, note: "A table or copy as long as the input is created.", allocates: true, only: /^go$/ },
  { cost: LIN, pattern: /(?<![\w$])([\w$]+)\.(?:iter|chars|bytes|into_iter)\(\)(?:\.\w+\(\))*\.(?:sum|product|max|min|count|rev|last)\b/, note: "This iterator reads every item.", only: /^rust$/ },
  { cost: LIN, pattern: /\bvec!\s*\[[^\n;]*;\s*([^\]\n]*)|\.(?:to_vec|clone|collect(?:::<[^()\n]*>)?|to_string|to_owned)\s*\(\)|Vec::with_capacity\s*\(/, note: "A table or copy as long as the input is created.", allocates: true, only: /^rust$/ },
];

/** Two-dimensional tables; the captures are the two lengths. */
const TABLES = [
  /new \w+\[\s*([A-Za-z_][^\]\n]*)\]\s*\[\s*([A-Za-z_][^\]\n]*)\]/,
  /vector<(?:std::)?vector<[^;\n]*?>>\s*\w+\s*\(\s*([^,;\n]*),[^;\n]*?vector<[^>\n]*>\s*\(\s*([^,;\n)]*)/,
  /vec!\s*\[\s*vec!\s*\[[^;\n]*;\s*([^\]\n]*)\]\s*;\s*([^\]\n]*)\]/,
];

/** Size of a table whose rows have the given length. */
function nest(rows: Cost, columns: Cost, items = false): Cost {
  const different = items || (!!rows.dim && !!columns.dim && rows.dim !== columns.dim);
  return { ...mul(rows, columns), l: 0, mixed: rows.mixed || columns.mixed || different };
}

/* ----------------------------- Estimator ---------------------------- */

const VISITED = /\b\w*(?:visited|seen|explored|dist(?:ance)?s?|indegree|in_degree|color)\w*\b/i;
/** Without distances, which exhaustive searches also carry. */
const VISITED_NAME = /\b\w*(?:visited|seen|explored|color)\w*\b/i;
const NEIGHBOURS = /\b\w*(?:graph|adj|neighbo|edges)\w*\b/i;
const UNDO = /\.(?:pop\w*|remove|delete|erase|truncate)\s*\(|= ?(?:false|False)\b|\bswap\b/;
const GROWS =
  /(?<![\w$])([\w$]+)(?:\[[^\n]{0,40}?\])?\.(?:append\w*|push\w*|add\w*|insert|put|set|offer\w*|extend|emplace\w*|entry)\s*\(|(?<![\w$])([\w$]+) ?= ?append ?\(|heappush ?\( ?(\w+)|(?<![\w$])([\w$]+)\[[^\n;=]{1,60}\] ?(?:\+\+|\+?= ?(?!=))/g;
const KNOWN_CALLS =
  /^(?:print|len|range|int|str|float|bool|list|dict|set|tuple|sum|min|max|abs|any|all|ord|chr|sorted|reversed|enumerate|zip|map|filter|isinstance|round|pow|divmod|deque|defaultdict|Counter|heappush|heappop|heapify|heapreplace|heappushpop|lru_cache|cache|bisect\w*|gcd|sqrt|super|type|next|iter|hash|id|input|parseInt|parseFloat|Number|String|Boolean|Array|Math|Symbol|BigInt|isNaN|Error|append|make|copy|delete|cap|panic|new|string|rune|byte|swap|move|gets?|puts|scanf|getline|static|typeid|decltype|require|resolve|reject|setTimeout|clearTimeout|setInterval|clearInterval|fetch|structuredClone|requestAnimationFrame|setState|expect|isFinite|clear|close|recover|complex|real|imag|fmax|fmin|fabs|floor|ceil|log\w*|exp|sin|cos|tan|hypot|isalpha|isdigit|isalnum|isspace|tolower|toupper|stoi|stol|chars|unwrap|sizeof|static_cast|vector|pair|make_pair|sort|stable_sort|reverse|accumulate|max_element|min_element|lower_bound|upper_bound|to_string|printf|cout|Some|Ok|Err|None|Box|Vec|println|assert|format|vec|drop|float64|int64|int32|u\d+|i\d+|usize|if|for|while|switch|return|catch|function|func|and|or|not|in|is|else|elif|match|with|lambda|yield|await|typeof|throw|raise|except|def|class|case|print\w*)$/;

interface RegionCost {
  /** Cost of one pass. */
  each: Cost;
  /** Cost shared by all passes of the loop around it. */
  shared: Cost;
}

/** Functions followed into each other before giving up, which bounds the stack. */
const MAX_CALL_DEPTH = 100;

/** Passes of a loop over a written-out list or a small range; 0 when unknown. */
function fixedPasses(header: string): number {
  const span = /range\( ?(\d+) ?, ?(\d+) ?\)|= ?(\d+) ?; ?\w+ ?<= ?(\d+) ?;|(\d+)\.\.=(\d+)$/.exec(header);
  if (span) {
    const [from, to] = span.slice(1).filter(Boolean).map(Number);
    return to - from + (header.includes("range") ? 0 : 1);
  }
  const range = /range\( ?(\d+) ?\)|< ?(\d+) ?;|0\.\.(\d+)$/.exec(header);
  if (range) return Number(range[1] ?? range[2] ?? range[3]);
  const list = / (?:in|of) ?[[(](.*)[\])]\)?$/.exec(header)?.[1];
  return list ? splitTop(list).length : 0;
}

/** A finished choice is copied into the results, which costs its length. */
function copiesResult(text: string): boolean {
  if (
    /(?:(?:append|push\w*|add|yield)\b ?\(? ?)(?:\w+\.(?:copy|slice|clone|to_vec)\(\)|(?:list|tuple)\( ?\w+ ?\)|\w+\[:\]|\[ ?\.\.\. ?\w+|new (?:\w+\.)*\w+<[^()\n]*>\( ?\w+|""\.join)|append\([^\n]{0,80}append\( ?\[\]/.test(
      text,
    )
  ) {
    return true;
  }
  return [...text.matchAll(/\.push_back\( ?(\w+) ?\)/g)].some((m) => new RegExp(`\\b${m[1]}\\.pop_back`).test(text));
}

const COLLECTION_METHOD =
  /^(?:push\w*|pop\w*|get|set|add|append|remove|insert|has|contains|size|peek|top|clear|find|delete|put|poll|offer|shift|unshift|sort|length|isEmpty|empty|front|back|keys|values|min|max|count|index|update|reverse|enqueue|dequeue|search)$/;

/** Receivers whose methods come from the language, not from the class being read. */
const BUILT_IN_OWNER = /^(?:Arrays|Collections|Math|Object|Array|List|Map|Set|sort|slices|strings)$/;
const CHILD_NAME = /^(?:self|this|super|left|right|lo|hi|low|high|l|r|next|prev|child\w*|kids?|node\w*|root|parent|sub\w*|tail|rest)$/;

class Estimator {
  readonly notes = new Set<string>();
  readonly doubts = new Set<string>();
  private done = new Map<Fn, Cost>();
  private active = new Set<Fn>();
  private memoryOf = new Map<Fn, Cost>();
  private byName = new Map<string, Fn>();
  /** Searches that mark what they visit: all calls together cost one full pass. */
  private marking = new Set<Fn>();
  private memory: Cost = ONE;

  constructor(
    private fns: Fn[],
    private names: Names,
    private language: string,
  ) {
    for (const fn of fns) this.byName.set(fn.name, fn);
    // A helper that builds something half as large returns a half.
    for (const fn of fns) {
      const half = /\b(\w+) ?= ?[^;=\n]{0,80}(?:\/\/? ?2|>> ?1)\b/.exec(fn.body.text)?.[1];
      if (half && !fn.body.text.includes(`${fn.name}(`) && new RegExp(`(?:\\w\\(|[[:]) ?${half} ?[:,)\\]]`).test(fn.body.text)) {
        names.markHalves(fn.name);
      }
    }
  }

  get space() {
    return this.memory;
  }

  private allocate(cost: Cost) {
    this.memory = maxCost(this.memory, cost);
  }

  /** Cost of the calls and operators on a line that hide a loop. */
  private hidden(own: string, around: Cost, sets: Set<string>): Cost {
    let total: Cost = ONE;
    for (const item of HIDDEN) {
      if (item.only && !item.only.test(this.language)) continue;
      const m = item.pattern.exec(own);
      if (!m) continue;
      // The code brings its own heapify or sorted, which is read separately.
      const callee = /^\W?(\w+)\s*\(/.exec(m[0])?.[1];
      if (callee && this.byName.has(callee)) continue;
      const operand = m.slice(1).find((part) => part) ?? "";
      const name = operand.replace(/^(?:self|this)\./, "").match(IDENT)?.[0] ?? "";
      if (item.lookup && name && this.names.isHash(name)) continue;
      if (operand && this.names.isConst(operand)) continue;
      const call = own.slice(m.index).match(/^[\w$]+(?:\[[^[\]\n]*\])*(?:\[[^[\]\n]*\]|\.\w+\s*\([^()\n]*\))/)?.[0];
      if (call && item.allocates && this.names.isShortSlice(call)) continue;
      if (sets.has(name) && around.p > 0) {
        // Work on one item of the input, whose own size we do not know.
        this.doubts.add(`work on "${name}" depends on how long each item is`);
        continue;
      }
      const size = this.sizes.get(name);
      if (size && (size.p === 0 || size.p > 1)) {
        total = maxCost(total, item.cost.l && size.p ? mul(size, LOG) : size);
        if (item.allocates) this.allocate(size);
        this.notes.add(item.note);
        continue;
      }
      // text[i:i + m] copies m items, not all of text.
      const width = /:\s*\w+\s*\+\s*([A-Za-z_]\w*)\s*\]/.exec(call ?? "")?.[1];
      const dim = this.names.dimOf(width ?? operand);
      total = maxCost(total, item.cost.p === 1 && item.cost.l === 0 ? { ...LIN, dim } : item.cost);
      this.notes.add(item.note);
      if (item.lookup && this.names.params.has(name)) {
        this.doubts.add(`"${name}" is treated as a list; if it is a set or map, that check is much cheaper`);
      }
      if (item.allocates) {
        const made: Cost = { p: Math.max(item.cost.p, 1), l: 0, x: 0, dim };
        this.allocate(this.table ? nest(this.table, made) : made);
      }
    }
    for (const pattern of TABLES) {
      const m = pattern.exec(own);
      if (!m || this.names.isConst(m[1]) || this.names.isConst(m[2])) continue;
      const table = nest(
        { ...LIN, dim: this.names.dimOf(m[1]) },
        { ...LIN, dim: this.names.dimOf(m[2]) },
      );
      total = maxCost(total, table);
      this.allocate(table);
    }
    for (const tree of this.names.ordered) {
      if (new RegExp(`\\b${escape(tree)}(?:\\.\\w+\\(|\\[)`).test(own)) {
        total = maxCost(total, LOG);
        this.notes.add("Each operation on a sorted map or set costs O(log n).");
      }
    }
    if (around.p > 0 && /^(?:java|go)$/.test(this.language) && this.builtString(own)) {
      total = maxCost(total, LIN);
      this.notes.add("Adding to a string copies it each time. A string builder avoids that.");
    }
    for (const list of this.names.linkedLists) {
      if (new RegExp(`\\b${escape(list)}\\.get\\(`).test(own)) {
        total = maxCost(total, LIN);
        this.notes.add("get(i) on a linked list walks there from one end.");
      }
    }
    for (const heap of this.names.heaps) {
      if (new RegExp(`\\b${escape(heap)}\\.(?:push|pop|poll|offer|add|remove)\\b`).test(own)) {
        total = maxCost(total, LOG);
        this.notes.add("Each heap operation costs O(log n).");
      }
    }
    return total;
  }

  private builtString(own: string): boolean {
    return [...own.matchAll(/\b(\w+) ?(?:\+= ?|= ?\1 ?\+ ?)\S/g)].some((m) =>
      /^(?:""|''|``)$/.test(this.names.valueOf(m[1]) ?? ""),
    );
  }

  /** How large each local collection gets. */
  private sizes = new Map<string, Cost>();
  /** Size of the collection a comprehension or .map is building right now. */
  private table: Cost | null = null;
  private draining = 0;
  /** Lists stored per key, as in an adjacency list. */
  private nested = false;

  /** Loops around the current line, outermost first. */
  private frames: { cost: Cost; own: string }[] = [];

  /** Items a collection reaches before the loop that creates it starts over. */
  private grownTo(name: string): Cost {
    const created = new RegExp(`(?:^|[^\\w$.])${escape(name)} ?(?::[^=\\n]{1,40})?:?= ?(?:\\[|\\{|new\\b|list|set|dict|deque|Vec|vec|String|""|'')|> ?${escape(name)} ?[;({]`);
    let size: Cost = ONE;
    for (let i = this.frames.length - 1; i >= 0; i--) {
      if (created.test(this.frames[i].own)) break;
      size = isOne(size) ? this.frames[i].cost : nest(this.frames[i].cost, size);
    }
    return size;
  }

  private growth(own: string) {
    for (const m of own.matchAll(GROWS)) {
      const name = m[1] ?? m[2] ?? m[3] ?? m[4];
      if (this.names.isFixed(name) || (m[4] && !this.names.isHash(name))) continue;
      if (this.names.params.has(name) && !m[4]) continue;
      const keyed = this.names.isHash(name);
      const around = this.grownTo(name);
      // A list kept on the object holds everything added over its lifetime.
      if (isOne(around) && !m[4] && /(?:self|this)\.$/.test(own.slice(0, m.index))) {
        this.allocate(LIN);
        this.sizes.set(name, maxCost(this.sizes.get(name) ?? ONE, LIN));
        continue;
      }
      const items: Cost = around.p === 0 ? around : { ...around, l: 0, graph: false };
      const added = /^\s*([A-Za-z_$][\w$]*)\s*\)/.exec(own.slice((m.index ?? 0) + m[0].length))?.[1];
      const made = added ? (this.names.valueOf(added) ?? "") : "";
      const isRow =
        (/^\[[^[\]]*\] ?\* ?\(?[A-Za-z]/.test(made) || /^\w+\[[^\]]*:[^\]]*\]$/.test(made)) &&
        !this.names.isConst(made);
      const each =
        added && !this.draining ? (this.sizes.get(added) ?? (isRow ? LIN : undefined)) : undefined;
      const size = each && each.p > 0 && items.p > 0 ? nest(items, each) : items;
      this.sizes.set(name, maxCost(this.sizes.get(name) ?? ONE, size));
      if (/\]\.\w+ ?\($/.test(m[0])) this.nested = true;
      if (isOne(around)) continue;
      this.allocate(around.p > 0 && (keyed || this.draining) ? LIN : size);
    }
    if (this.frames.some((frame) => frame.cost.p > 0) && this.builtString(own)) this.allocate(LIN);
  }

  private whole = "";

  private calls(own: string, self: Fn | null, around: Cost): Cost {
    let total: Cost = ONE;
    for (const m of own.matchAll(/(?<![\w$])([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (own[(m.index ?? 0) - 1] === ".") continue;
      const name = m[1];
      const target = this.byName.get(name);
      if (target && target !== self) {
        const cost = this.fn(target);
        this.allocate(this.memoryOf.get(target) ?? ONE);
        const freshMarks = /\b\w*(?:visited|seen)\w*\s*:?=|\bset\s*\(\s*\)|new (?:Hash)?Set/.test(own);
        if (around.p > 0 && this.marking.has(target) && !freshMarks) continue;
        total = maxCost(total, cost);
      } else if (
        !target &&
        around.p > 0 &&
        !KNOWN_CALLS.test(name) &&
        !this.names.params.has(name) &&
        /^[a-z]/.test(name) &&
        // "vector<int> row(n)" declares a variable.
        !(this.language === "cpp" && /[\w>&*]\s+$/.test(own.slice(0, m.index).replace(/\breturn\s+$/, "")))
      ) {
        this.doubts.add(`${name}() is not in the code, so its cost is unknown`);
      }
    }
    // uf.union(a, b): follow a method when its object is made from a class in this code.
    // Union-find is followed on any object, as it is usually passed in as a parameter.
    for (const m of own.matchAll(/(?<![\w$.])(\w+)\.(\w+)\s*\(/g)) {
      const target = this.byName.get(m[2]);
      if (!target || target === self || /^(?:self|this)$/.test(m[1])) continue;
      const made = /^(?:new )?([A-Z]\w*) ?\(/.exec(this.names.valueOf(m[1]) ?? "")?.[1];
      const ours = !!made && new RegExp(`\\bclass ${made}\\b`).test(this.whole);
      const cost = ours || this.names.joinsByRank() ? this.fn(target) : ONE;
      if (ours || cost.alpha) total = maxCost(total, cost);
    }
    if (/(?:self|this)\.(\w+)\s*\(/.test(own)) {
      for (const m of own.matchAll(/(?:self|this)\.(\w+)\s*\(/g)) {
        const target = this.byName.get(m[1]);
        if (target && target !== self) total = maxCost(total, this.fn(target));
      }
    }
    return total;
  }

  private region(region: Region, self: Fn | null, around: Cost, sets: Set<string>, outer: Region | null): RegionCost {
    let each: Cost = ONE;
    let shared: Cost = ONE;
    for (const loop of region.loops) {
      const result = this.loop(loop, self, around, sets, outer ? region : null);
      each = maxCost(each, result.each);
      shared = maxCost(shared, result.shared);
    }
    this.growth(region.own);
    each = maxCost(each, this.hidden(region.own, around, sets), this.calls(region.own, self, around));
    return { each, shared };
  }

  /** `within` is the body of the loop around this one, if any. */
  private loop(loop: Loop, self: Fn | null, around: Cost, sets: Set<string>, within: Region | null): RegionCost {
    const it = iterationsOf(loop, this.names, this.language);
    if (it.doubt) this.doubts.add(it.doubt);
    const innerSets = new Set([...sets, ...it.sets]);
    const inside = mul(around, it.cost);
    const grown = /(\w+)\.concat\( ?\1\.map|\[ ?\.\.\.(\w+) ?, ?\.\.\.\2\.map/.exec(loop.raw);
    if (loop.header.startsWith("fold ") && grown) {
      this.notes.add("The list of results doubles for every item, and each result is copied.");
      const copies: Cost = { ...EXP, p: 1, factor: 1 };
      this.allocate(copies);
      return { each: copies, shared: ONE };
    }
    if (around.p > 0 && this.doubles(loop)) {
      this.notes.add("The collection doubles on every pass of the outer loop.");
      this.allocate(EXP);
      return { each: EXP, shared: ONE };
    }

    if (it.drains) {
      const cost = this.drain(loop, it.drains, self, inside, innerSets);
      return within ? { each: ONE, shared: cost } : { each: cost, shared: ONE };
    }

    const outerTable = this.table;
    // A list kept in a variable is thrown away after each pass, not stored in the result.
    const before = within?.text.slice(0, Math.max(0, within.text.indexOf(loop.raw))) ?? "";
    const table = /[^=!<>]=\s*[\w$.()[\]]*$/.test(before) ? null : outerTable;
    if (loop.allocates && !isOne(it.cost)) {
      this.table = table ? nest(table, it.cost, it.items) : it.cost;
      this.allocate(this.table);
    }
    if (isOne(it.cost)) it.sets.forEach((name) => this.names.small.add(name));
    // Pages of a list: n / size passes over size items each.
    if (it.step) this.names.small.add(it.step);
    this.frames.push({ cost: it.cost, own: loop.body.own });
    const inner = this.region(loop.body, self, inside, innerSets, loop.body);
    const test = /^(?:while\b|for\b[^;]*;)/.test(loop.header) ? loop.header.replace(/^\w+/, "").split(";").slice(0, 2).pop() : null;
    if (test && !it.cost.random) inner.each = maxCost(inner.each, this.calls(test, self, inside));
    this.frames.pop();
    this.table = outerTable;
    const total = this.combine(loop, it, inner);

    if (within && it.carries && this.startsOfRunsOnly(loop, within)) {
      this.notes.add("Only the first item of each run is followed, so every item is counted once.");
      return { each: ONE, shared: total };
    }
    if (within && it.carries && this.progressCarriesOver(loop, within)) {
      this.notes.add(
        "The inner while loop never starts over, so its steps add up to at most n in total.",
      );
      return { each: ONE, shared: total };
    }
    // for x in sorted(items): the sort happens once, before the loop.
    if (/^for\b[^;]*\bsorted ?\(/.test(loop.header) && it.cost.p > 0) {
      this.notes.add("Sorting costs O(n log n).");
      return { each: maxCost(total, mul(it.cost, LOG)), shared: ONE };
    }
    return { each: total, shared: ONE };
  }

  private combine(loop: Loop, it: Iterations, inner: RegionCost): Cost {
    if (isOne(it.cost)) {
      if (loop.header.startsWith("each ") || it.sets.length) {
        this.notes.add("A loop with a fixed number of passes does not change the growth.");
      }
      return maxCost(inner.each, inner.shared);
    }
    const innerLoops = loop.body.loops.map((child) => iterationsOf(child, this.names, this.language));

    // Every subset of every subset: 3ⁿ pairs in total.
    if (it.cost.x === 1 && loop.body.loops.some((child) => /\( ?(\w+) ?- ?1 ?\) ?& ?\w/.test(child.header + child.body.text))) {
      this.notes.add("Going through every subset of every subset takes 3ⁿ steps in total.");
      return { ...EXP, base: 3 };
    }

    // Shell sort: each gap costs at most n²/gap, and those add up to about n².
    if (it.scaled && inner.each.p >= 2 && new RegExp(`\\[[^\\]\\n]*- ?${escape(it.scaled)} ?\\]`).test(loop.body.text)) {
      this.notes.add("The steps shrink every round, and the rounds add up to about n² at worst.");
      return maxCost(inner.each, inner.shared);
    }
    // Groups, buckets and counts: however they are split, the parts add up to n items.
    const container = (it.bound ?? "").match(IDENT)?.find((name) => !/^(?:enumerate|sorted|list|Object|values|entries)$/.test(name));
    const overGroup = (child: Iterations) => {
      if (child.items && it.items && it.sets.includes((child.bound ?? "").match(IDENT)?.[0] ?? "")) {
        return !!container && this.names.splitsItems(container);
      }
      return false;
    };
    const overCount = (child: Loop) => {
      const used = /range\( ?(\w+)\[ ?(\w+) ?\] ?\)|(?:= ?0 ?;[^;]*< ?|\( ?|0 ?\.\. ?)(\w+)\[ ?(\w+) ?\](?: ?--| ?> ?0| ?;|$)/.exec(child.header);
      const name = used?.[1] ?? used?.[3];
      if (name) return it.sets.includes(used?.[2] ?? used?.[4] ?? "") && this.names.isTally(name);
      // for (age, count) in tally: for _ in 0..count
      const count = /(?:range\( ?|\b0 ?\.\. ?|< ?)(\w+) ?(?:\)|;|$)/.exec(child.header)?.[1];
      return !!count && !!container && it.sets.includes(count) && this.names.isTally(container);
    };
    const growing = innerLoops.flatMap((child, i) => (child.cost.p > 0 ? [{ child, loop: loop.body.loops[i] }] : []));
    const split = growing.some(({ child }) => overGroup(child));
    const whole = growing.length > 0 && growing.every((each) => overGroup(each.child) || overCount(each.loop));
    if (whole && inner.each.p >= 2 && !inner.each.x) {
      this.notes.add("Pairs are only made inside each group; the worst case is one group holding everything.");
      return maxCost(it.cost, inner.shared, inner.each);
    }
    if (whole && !inner.each.x) {
      this.notes.add("The inner loop goes through each item once overall, because the groups add up to n items.");
      // Sorting every group costs at most as much as sorting everything at once.
      if (split && /\bsort(?:ed)?\b/.test(loop.body.own)) return maxCost(it.cost, inner.shared, NLOGN);
      const total = split && NEIGHBOURS.test(container ?? "") ? GRAPH : LIN;
      return maxCost(it.cost, inner.shared, mul(total, { ...inner.each, p: 0 }));
    }
    // 1 + 2 + 4 + … + n is less than 2n, so the log factor disappears.
    if (it.scaled && inner.each.p >= 1) {
      const onlyScaled = innerLoops.every((child) => {
        const used = (child.bound ?? "").match(IDENT) ?? [];
        return child.cost.p === 0 || (used.length > 0 && used.every((name) => name === it.scaled || /^(?:length|size|len)$/.test(name)));
      });
      if (innerLoops.length && onlyScaled) {
        this.notes.add("The inner loop doubles or halves each time, and those sizes add up to less than 2n.");
        return maxCost(inner.each, inner.shared);
      }
    }
    // log(n/1) + log(n/2) + … + log(n/n) adds up to about n.
    if (it.cost.p === 1 && inner.each.p === 0 && inner.each.l === 1 && innerLoops.some((child) => child.start && it.sets.includes(child.start))) {
      this.notes.add("The inner loop gets shorter as the outer one moves on, and those lengths add up to about n.");
      return maxCost(it.cost, inner.shared);
    }
    // n/2 + n/3 + n/5 + … as in the sieve of Eratosthenes.
    if (innerLoops.some((child) => child.step && (it.sets.includes(child.step) || it.varies?.includes(child.step)))) {
      this.notes.add("The inner loop takes bigger steps each time, so its total is far below n².");
      return { p: 1, l: /\bif\b/.test(loop.body.own) || it.cost.p < 1 ? 0.5 : 1, x: 0 };
    }

    const cost = mul(it.cost, inner.each);
    const a = it.cost.dim;
    const b = inner.each.dim;
    const ofItem = innerLoops.some((child) => {
      const bound = (child.bound ?? "").replace(/^(?:enumerate|reversed|sorted|list)\s*\((.*)\)$/, "$1");
      return it.sets.some(
        (v) => (child.items && bound === v) || new RegExp(`\\w\\[ ?${escape(v)} ?\\]`).test(bound),
      );
    });
    const different =
      it.cost.p === 1 && inner.each.p === 1 && ((!!a && !!b && a !== b) || ofItem);
    // Every subset or order, with a loop over n for each.
    const factor = it.cost.x && inner.each.p >= 1 ? Math.floor(inner.each.p) : cost.factor;
    return maxCost({ ...cost, factor, mixed: cost.mixed || different }, inner.shared, it.cost);
  }

  /** Adding to a list while looping over a copy of that same list. */
  private doubles(loop: Loop): boolean {
    const copied = /range\(\s*len\(\s*(\w+)\s*\)\s*\)|\blist\(\s*(\w+)\s*\)|\b(\w+)\[:\]|\.\.\.(\w+)\]/.exec(loop.header);
    const name = copied?.slice(1).find((part) => part);
    if (name) {
      const empties = change(name, loop.body.text, this.names).removed;
      return !empties && REFILLS(name).test(loop.body.text);
    }
    const source = / in (\w+)$/.exec(loop.header)?.[1];
    return (
      !!source &&
      !!loop.allocates &&
      new RegExp(`\\b${escape(source)} ?(?:\\+= ?|= ?${escape(source)} ?\\+ ?|\\.extend ?\\()[[(]`).test(this.whole)
    );
  }

  /** Longest-run pattern: skip x when x - 1 is in the set, then count upwards. */
  private startsOfRunsOnly(loop: Loop, within: Region): boolean {
    const membership = /\b(?:in|has|contains|containsKey|count|find)\b/;
    return (
      membership.test(loop.header) &&
      this.names.mentions(loop.header, new Set((loop.header.match(IDENT) ?? []).filter((n) => this.names.isHash(n)))) &&
      /\bif\b[^\n]*- ?1/.test(within.own) &&
      membership.test(within.own)
    );
  }

  /** True when nothing around the loop resets the variables that drive it. */
  private progressCarriesOver(loop: Loop, within: Region): boolean {
    const outside = within.text.replace(loop.raw, "\n");
    const condition = loop.header.replace(/^\w+/, "").split(/&&|\|\|| and | or /).join(" ");
    const drivers = [...new Set(condition.match(IDENT) ?? [])].filter((name) => {
      const how = change(name, loop.body.text, this.names);
      return how.stepped || how.removed || how.linked;
    });
    if (!drivers.length || outside === within.text) return false;
    return drivers.every((name) => {
      const v = escape(name);
      const assigned = [
        ...outside.matchAll(new RegExp(`(?:^|[^\\w$.])${v} ?:?=(?!=) ?([^\\n;]{0,80})`, "g")),
      ].some((m) => {
        if (new RegExp(`\\b${v}\\b`).test(m[1])) return false;
        // "j = i … i = j": the outer loop jumps to where the inner one stopped.
        const from = /^([A-Za-z_]\w*)(?: ?\+ ?1)?$/.exec(m[1].trim())?.[1];
        return !from || !new RegExp(`(?:^|[^\\w$.])${escape(from)} ?= ?${v}\\b(?! ?-)`).test(outside);
      });
      const inTuple = new RegExp(`(?:^|\\n)\\s*(?:\\w+, ?)*${v}(?:, ?\\w+)+ ?:?= |(?:^|\\n)\\s*(?:\\w+, ?)+${v} ?:?= `).test(outside);
      return !assigned && !inTuple;
    });
  }

  /** while queue: take one, look at its neighbours, add new ones. */
  private drain(loop: Loop, queue: string, self: Fn | null, inside: Cost, sets: Set<string>): Cost {
    const text = loop.body.text;
    this.draining++;
    this.frames.push({ cost: LIN, own: loop.body.own });
    const inner = this.region(loop.body, self, inside, sets, loop.body);
    this.frames.pop();
    this.draining--;
    const flat = (r: Region): Loop[] => r.loops.flatMap((child) => [child, ...flat(child.body)]);
    const loops = flat(loop.body);
    const heap =
      this.names.heaps.has(queue) || new RegExp(`heappop ?\\( ?${escape(queue)}\\b`).test(text);
    this.allocate(LIN);
    if (/\bchildren\b|(?:\.|->)(?:left|right)\b/.test(text)) {
      this.notes.add("Each tree node is added and removed once.");
      return LIN;
    }
    const varied = loops.filter((child) => iterationsOf(child, this.names, this.language).cost.p > 0);
    const overLevel = (child: Loop) =>
      !new RegExp(`(?:\\w\\[|\\.get\\() ?${escape(queue)}\\b`).test(child.header) &&
      new RegExp(`\\b${escape(queue)}\\b|\\b(?:size|level\\w*)\\b`).test(child.header);
    if (varied.some((child) => !overLevel(child))) {
      if (!VISITED.test(this.whole) && !NEIGHBOURS.test(this.whole)) {
        this.doubts.add("a queue or stack that refills itself in a way I could not follow");
      }
      const overAll = varied.find((child) => /range|\.\.|;/.test(child.header) && !/\[/.test(child.header));
      if (overAll) {
        const other = !VISITED.test(this.whole) && !NEIGHBOURS.test(this.whole) && !!iterationsOf(overAll, this.names, this.language).cost.dim;
        return { ...LIN, p: 2, mixed: other };
      }
      this.notes.add("Graph search: each vertex and each edge is handled a fixed number of times.");
      return heap ? mul(GRAPH, LOG) : GRAPH;
    }
    const onGrid = /\]\[[^\]\n]+\] ?=(?!=)|\.(?:add|insert)\( ?\(? ?\w+ ?, ?\w+ ?\)/.test(text) && /\b(?:d[rcxy]|dirs?|directions|moves|delta\w*)\b|[-+] ?1 ?, ?\w+ ?[\])}][^]{0,80}\w ?, ?\w+ ?[-+] ?1 ?[\])}]/.test(text);
    // Started again from every cell, the searches share one visited grid.
    if (onGrid && this.frames.filter((frame) => frame.cost.p > 0).length >= 2) {
      this.notes.add("Each grid cell is visited once.");
      return LIN;
    }
    if (onGrid) {
      this.notes.add("Each grid cell is visited once.");
      const grid: Cost = { ...LIN, p: 2, mixed: true };
      this.allocate(grid);
      return heap ? mul(grid, LOG) : grid;
    }
    this.notes.add("Each item enters and leaves the queue or stack once.");
    return heap ? NLOGN : maxCost(LIN, mul(LIN, { ...inner.each, p: 0 }));
  }

  fn(fn: Fn): Cost {
    const known = this.done.get(fn);
    if (known) return known;
    if (this.active.has(fn)) return ONE;
    if (this.active.size > MAX_CALL_DEPTH) {
      this.doubts.add("a very long chain of functions");
      return ONE;
    }
    this.active.add(fn);
    const { memory, frames } = this;
    this.memory = ONE;
    this.frames = [];
    const { each, shared } = this.region(fn.body, fn, ONE, new Set(), null);
    const plain = maxCost(each, shared);
    const cost = this.recursion(fn, plain);
    this.memoryOf.set(fn, this.memory);
    this.memory = maxCost(memory, this.memory);
    this.frames = frames;
    this.active.delete(fn);
    this.done.set(fn, cost);
    return cost;
  }

  top(region: Region): Cost {
    const { each, shared } = this.region(region, null, ONE, new Set(), null);
    return maxCost(each, shared);
  }

  /** Building an adjacency list stores every edge. */
  finish(time: Cost) {
    if (time.graph && this.nested) this.allocate(GRAPH);
  }

  setWhole(code: string) {
    this.whole = code;
  }

  /* ---------------------------- Recursion --------------------------- */

  private selfCalls(text: string, name: string) {
    const calls: { args: string; at: number; end: number }[] = [];
    const re = new RegExp(`(?:^|[^\\w$])${escape(name)}\\s*\\(`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) && calls.length < 40) {
      const open = m.index + m[0].length;
      const dot = m[0].startsWith(".") || m[0].startsWith(">");
      if (dot && COLLECTION_METHOD.test(name)) {
        // this.items.pop() inside pop() is the list's own method, not recursion.
        // this.left.insert(x) inside insert() is.
        const owner = /(\w+)(?:\)|\]|\?)*[.>-]*$/.exec(text.slice(Math.max(0, m.index - 60), m.index + 1))?.[1] ?? "";
        const element = /[\])]\??\.?-?$/.test(text.slice(Math.max(0, m.index - 3), m.index));
        const holder = element
          ? (/(\w+)(?:\[[^\]\n]*\]|\.get\([^()\n]*\))\??-?$/.exec(text.slice(Math.max(0, m.index - 60), m.index))?.[1] ?? "")
          : owner;
        const value = this.names.valueOf(holder) ?? "";
        const ownClass = /^[A-Z]/.test(holder) && !BUILT_IN_OWNER.test(holder) && this.whole.includes(`class ${holder}`);
        const builtIn = !element && /^(?:[[{]|new (?:Array|Map|Set|\w*(?:List|Deque|Queue|Stack|Map|Set))\b|list\(|dict\(|set\(|deque\()/.test(value);
        if (builtIn || (!CHILD_NAME.test(holder) && !ownClass && !/^(?:None|null|nullptr|nil)\b/.test(value))) {
          re.lastIndex = open;
          continue;
        }
      }
      let depth = 1;
      let i = open;
      while (i < text.length && depth > 0) {
        if ("([{".includes(text[i])) depth++;
        else if (")]}".includes(text[i])) depth--;
        i++;
      }
      calls.push({ args: text.slice(open, i - 1), at: m.index, end: i });
      re.lastIndex = open;
    }
    return calls;
  }

  /** C++ copies a vector or string passed without & on every call. */
  private copiesArguments(fn: Fn): boolean {
    if (this.language !== "cpp") return false;
    const list = new RegExp(`\\b${fn.name} ?\\(([^{};]{0,300})\\) ?(?:const ?)?\\{`).exec(this.whole)?.[1] ?? "";
    return splitTop(list.replace(/<[^()]*?>+/g, "")).some((param) => /\b(?:vector|string|deque|list|(?:unordered_)?(?:map|set))\b/.test(param) && !/[&*]|::(?:const_|reverse_)*(?:iterator|size_type|value_type)\b/.test(param));
  }

  private recursion(fn: Fn, work: Cost): Cost {
    const copied = this.copiesArguments(fn);
    if (copied) this.notes.add("An argument is copied on every call because it is passed by value.");
    const cost = this.recursionOf(fn, copied ? maxCost(work, LIN) : work);
    if (copied && this.selfCalls(fn.body.text, fn.name).length) this.allocate({ ...LIN, p: 2 });
    if (!cost.x || cost.factor) return cost;
    if (copiesResult(fn.body.text)) {
      this.notes.add("Each finished result is copied, which takes up to n steps.");
      const total: Cost = { ...cost, p: 1, factor: 1 };
      if (!/\byield\b/.test(fn.body.text)) this.allocate(total);
      return total;
    }
    const kept = /(?<![\w$])([\w$]+)\.(?:push\w*|append|add)\s*\(/.exec(fn.body.text)?.[1];
    if (kept && !this.names.isHash(kept) && !new RegExp(`\\b${escape(kept)}\\.(?:pop|remove|delete|truncate)`).test(fn.body.text)) {
      this.allocate(cost);
    }
    return cost;
  }

  private recursionOf(fn: Fn, plain: Cost): Cost {
    const text = fn.body.text;
    const calls = this.selfCalls(text, fn.name);
    if (!calls.length) return plain;
    this.recursive = true;

    if (shufflesUntilSorted(text)) {
      this.allocate(LIN);
      return SHUFFLES;
    }
    // parent[x] = find(parent[x]): the walk flattens the tree for later calls.
    const upward = calls.length === 1 ? /(?:^|[ ,(])([\w.]+\[ ?(\w+) ?\])$/.exec(calls[0].args.trim()) : null;
    if (upward && fn.params.includes(upward[2])) {
      const target = upward[1].replace(/[$.[\]]/g, "\\$&");
      const climbs = new RegExp(`${target} ?[!=]==? ?${upward[2]}\\b|\\b${upward[2]} ?[!=]==? ?${target}`);
      if (climbs.test(text)) {
        const cost = unionFindCost(new RegExp(`${target} ?=(?!=)`).test(text), this.names.joinsByRank());
        this.allocate(cost.p ? LIN : LOG);
        return cost;
      }
    }

    const looped: { loop: Loop; it: Iterations }[] = [];
    const visit = (region: Region) => {
      for (const loop of region.loops) {
        if (this.selfCalls(loop.body.text, fn.name).length) {
          looped.push({ loop, it: iterationsOf(loop, this.names, this.language) });
        }
        visit(loop.body);
      }
    };
    visit(fn.body);
    const inLoop = looped.find(({ it }) => it.cost.p > 0);

    const args = calls.map((call) => call.args).join(" ; ");
    const memo =
      fn.memoized || /\b(?:memo\w*|\w*cache\w*|dp|lookup)\b/i.test(text);
    const overTree = /(?:\.|->)\s*(?:left|right|children|next|child)\b/.test(text);
    const marked = this.marksParameter(fn);
    const marks = !!marked || VISITED_NAME.test(text) || /\w\[[^\n\]]+\] ?= ?(?:true|True)\b/.test(text) || /\[[^\n\]]+\]\[[^\n\]]+\] ?= ?(?!=)/.test(text);
    const undoes = marked
      ? new RegExp(`\\b${escape(marked)}(?:\\.(?:pop\\w*|remove|delete|discard|erase)\\b|\\[[^\\]\\n]+\\] ?= ?(?:false|False|0)\\b)`).test(text)
      : UNDO.test(text);

    if (memo) {
      const varied = this.variedArguments(calls.map((call) => splitTop(call.args)));
      const states: Cost =
        varied >= 2 ? { ...LIN, p: 2, mixed: true } : { ...LIN };
      this.notes.add("Results are remembered, so each subproblem is solved once.");
      this.allocate(varied >= 2 ? states : LIN);
      const work = inLoop ? { ...inLoop.it.cost } : { ...plain, p: Math.min(plain.p, 1) };
      return mul(states, work);
    }

    const branches = this.callsPerRun(text, calls);
    const fixed = looped.filter(({ it }) => isOne(it.cost)).map(({ loop }) => fixedPasses(loop.header)).pop() ?? 0;
    const parts = branches * Math.max(fixed, 1);
    const byTwo = calls.every(
      (call) => /(?:\/\/? ?2|>> ?1)\b/.test(call.args) || this.names.mentions(call.args, this.names.shrunk),
    );
    const splits = (into: number): Cost => {
      this.allocate(LOG);
      const power = Math.log(parts) / Math.log(into);
      const whole = Math.abs(power - Math.round(power)) < 1e-9 ? Math.round(power) : power;
      this.notes.add(`Each call makes ${parts} calls on inputs ${into === 2 ? "half" : "part of"} the size, about n^${Number(whole.toFixed(2))} calls in total.`);
      if (plain.p < whole) return { ...LIN, p: whole };
      return plain.p === whole ? mul(plain, LOG) : plain;
    };
    if (parts >= 3 && !inLoop && byTwo) return splits(2);
    const third = calls.map((call) => [...this.names.parts].find(([name]) => new RegExp(`[-+] ?${escape(name)}\\b`).test(call.args)));
    if (parts >= 2 && !inLoop && third.length && third.every(Boolean)) {
      const k = third[0]?.[1] ?? 3;
      return splits(k / (k - 1));
    }

    if (marks && !undoes) {
      this.allocate(LIN);
      this.marking.add(fn);
      const steps = splitTop(args, ";").join(" ");
      const moves = this.variedArguments(calls.map((call) => splitTop(call.args)));
      if ((moves >= 2 && /[-+] ?1\b.*[-+] ?1\b/.test(steps)) || /\bd[rcxy]\b|\bdir/.test(steps)) {
        this.notes.add("Each grid cell is visited once.");
        this.allocate({ ...LIN, p: 2, mixed: true });
        return { ...LIN, p: 2, mixed: true };
      }
      if (inLoop && !inLoop.it.items && !NEIGHBOURS.test(inLoop.loop.header)) {
        this.notes.add("Each vertex scans a full row to find its neighbours.");
        return { ...LIN, p: 2 };
      }
      // Writing a cell before the calls and again after them is trying out, not marking.
      const resets = (text.match(/\w\[[^\]\n]+\]\[[^\]\n]+\] ?=(?!=)/g) ?? []).length > 1;
      if (fixed > 1 && !resets && /\w\[[^\]\n]+\]\[[^\]\n]+\]/.test(text)) {
        this.notes.add("Each grid cell is visited once.");
        this.allocate({ ...LIN, p: 2, mixed: true });
        return { ...LIN, p: 2, mixed: true };
      }
      if (inLoop) {
        this.notes.add("Graph search: each vertex and each edge is handled a fixed number of times.");
        return GRAPH;
      }
    }

    // for (const part of box) walk(part): the whole nested structure, once.
    const nested = looped.some(
      ({ it }) =>
        it.items &&
        calls.some((call) => {
          const at = fn.params.indexOf(it.bound ?? "");
          return at >= 0 && it.sets.includes(splitTop(call.args)[at] ?? "");
        }),
    );
    // walk(node.kids[i]): each call goes one step down a tree.
    const down = calls.every((call) => {
      const from = /^(\w+)(?:\.|->)\w+(?:\[[^\]]*\]|\.get\([^)]*\))$/.exec(splitTop(call.args)[0]?.trim() ?? "")?.[1];
      return !!from && fn.params.includes(from);
    });
    if (overTree || nested || down) {
      this.allocate(LIN);
      if (plain.p > 0 && !inLoop) this.doubts.add("a tree walk whose cost depends on how balanced the tree is");
      this.notes.add("Each node is visited once. The call stack is as deep as the tree or list.");
      return mul(LIN, inLoop ? ONE : plain);
    }

    if (inLoop) {
      this.allocate(LIN);
      const { sets: variables, bound = "" } = inLoop.it;
      // go(i + 1) into the parameter the loop starts from: later calls see fewer items.
      const passesVariable = calls.some((call) =>
        splitTop(call.args).some(
          (arg, at) =>
            variables.some((v) => new RegExp(`^${escape(v)}(?: ?\\+ ?1)?$`).test(arg)) &&
            !!fn.params[at] &&
            new RegExp(`\\b${escape(fn.params[at])}\\b`).test(bound),
        ),
      );
      this.doubts.add("a recursive search whose size depends on how much it can skip");
      const countsDown = calls.every((call) =>
        variables.some((v) => new RegExp(`- ?${escape(v)}\\b`).test(call.args)),
      );
      if (countsDown) {
        this.notes.add("Every smaller amount is worked out again and again, so the calls roughly double per step.");
        return EXP;
      }
      if (passesVariable) {
        this.notes.add("Each item is either taken or skipped, so the number of paths doubles per item.");
        return EXP;
      }
      this.notes.add("Every remaining choice is tried at every level, which gives n! orders.");
      return FACT;
    }

    // Children in a heap: the slot number doubles while nothing else counts down.
    const slot = calls.some((call) => {
      const given = splitTop(call.args);
      const params = fn.params.slice(-given.length);
      return (
        !/- ?1\b/.test(call.args) &&
        given.some(
          (arg, at) =>
            (CHILD_SLOT.test(arg.trim()) || this.names.doubled.has(arg.trim())) &&
            !!params[at] &&
            new RegExp(`\\[ ?${escape(params[at])} ?\\]|\\b${escape(params[at])} ?(?:<|>)|(?:=|largest|smallest) ?${escape(params[at])}\\b`).test(text),
        )
      );
    });
    const oneThird = branches < 2 && calls.every((call) => this.names.mentions(call.args, this.names.thirds()));
    const halves = slot || oneThird || calls.some(
      (call) => SHRINK.test(call.args) || this.names.mentions(call.args, this.names.shrunk) ||
        /% ?\w/.test(call.args),
    );
    const helpers = [...new Set(text.match(IDENT) ?? [])]
      .map((name) => this.byName.get(name))
      .filter((other): other is Fn => !!other && other !== fn);
    const pivots = /pivot|partition|\blt\b[^]*\bgt\b|\bif \w+ ?[<>]=? ?\w+(?:\[[^\]\n]*\])? ?\]/i.test([text, ...helpers.map((other) => other.body.text)].join("\n"));

    if (pivots && !halves) {
      this.allocate(LOG);
      if (branches < 2) {
        this.notes.add("Only one side of the pivot is searched: O(n) on average, O(n²) at worst.");
        return LIN;
      }
      this.notes.add("Quicksort splitting: O(n log n) on average, O(n²) with unlucky pivots.");
      return NLOGN;
    }
    if (!halves && fixed > 1) {
      this.allocate(LIN);
      this.notes.add(`Each call tries ${fixed} choices and calls itself for each, so the calls multiply by up to ${fixed} per level.`);
      return { ...EXP, base: fixed === 2 ? undefined : fixed };
    }
    if (halves) {
      if (parts < 2) {
        this.allocate(LOG);
        this.notes.add("Each call keeps only a fraction of the input, so there are about log n calls.");
        return plain.p > 0 ? plain : mul(LOG, plain);
      }
      this.allocate(LOG);
      if (parts > 2) this.doubts.add("a recursion that splits into more than two parts");
      this.notes.add(
        plain.p > 0
          ? "Splitting in half with linear work per level gives O(n log n)."
          : "Splitting in half with constant work per call visits about 2n calls.",
      );
      return plain.p === 1 ? mul(plain, LOG) : maxCost(LIN, plain);
    }
    this.allocate(LIN);
    if (branches < 2) {
      this.notes.add("Each call makes one smaller call, so there are about n calls.");
      return mul(LIN, { ...plain, dim: null });
    }
    this.notes.add("Each call makes two or more smaller calls, so the number of calls can double per level.");
    return EXP;
  }

  recursive = false;

  /** The collection a function uses to remember which arguments it has handled. */
  private marksParameter(fn: Fn): string | undefined {
    const text = fn.body.text;
    for (const param of fn.params) {
      const p = escape(param);
      const m = new RegExp(
        `\\b(\\w+)(?:\\.(?:add|set|insert|put)\\( ?${p}\\b|\\[ ?${p}(?:\\.\\w+)? ?\\](?: ?, ?\\w+\\[[^\\]\\n]*\\])* ?=(?!=) ?(?!false|False))`,
      ).exec(text);
      const name = m?.[1];
      if (!name || !m) continue;
      const v = escape(name);
      // a[i], a[k] = a[k], a[i] swaps items; it does not mark them.
      if (new RegExp(`\\b${v}\\[[^\\]\\n]+\\] ?, ?${v}\\[|= ?${v}\\[ ?${p} ?\\] ?;`).test(text)) continue;
      const checked = new RegExp(
        `\\b(?:in|not in) ${v}\\b|\\b${v}(?:\\.(?:has|get|contains\\w*|count|find)\\b|\\[[^\\]\\n]+\\](?! ?(?:=(?!=)|,)))`,
      );
      if (checked.test(text)) return name;
    }
    return undefined;
  }

  /** How many argument positions change between calls. */
  private variedArguments(calls: string[][]): number {
    const width = Math.max(...calls.map((args) => args.length));
    let varied = 0;
    for (let i = 0; i < width; i++) {
      if (calls.some((args) => /[-+] ?\w/.test(args[i] ?? "") && !/^\w+$/.test(args[i] ?? ""))) varied++;
    }
    return varied;
  }

  /** The most self-calls one run can make: calls in separate branches do not add up. */
  private callsPerRun(text: string, calls: { at: number; end: number }[]): number {
    let most = 1;
    let run = 1;
    for (let i = 1; i < calls.length; i++) {
      const between = text.slice(calls[i - 1].end, calls[i].at + 1);
      const ternary = /^\s*:/.test(between) || /\?[^:\n]*$/.test(text.slice(Math.max(0, calls[i - 1].at - 60), calls[i - 1].at + 1)) && between.includes(":");
      if (/\belse\b|\belif\b|\breturn\b/.test(between) || ternary) {
        // "left = f(a)\n return left + f(b)" is one path, not two branches.
        const line = text.slice(text.lastIndexOf("\n", calls[i - 1].at) + 1, calls[i - 1].at + 1);
        // "if f(a): return True\n return f(b)" may well run both.
        const statement = line.slice(line.search(/[^;{}]*$/));
        const tested = /^\s*(?:else |el)?if\b[^:]*$/.test(statement) && (!statement.includes("(") || statement.split("(").length > statement.split(")").length);
        if (tested && !/\belse\b|\belif\b/.test(between)) {
          run++;
          most = Math.max(most, run);
          continue;
        }
        const stored = /=\s*$|=[^=]*$/.test(line) && !/\breturn\b/.test(line) && !/\belse\b|\belif\b/.test(between);
        run = stored ? run + 1 : 1;
      } else run++;
      most = Math.max(most, run);
    }
    return most;
  }
}

function depthOf(region: Region): number {
  return region.loops.reduce((deepest, loop) => Math.max(deepest, 1 + depthOf(loop.body)), 0);
}

const NEARLY_CONSTANT =
  "O(α(n)) on average over many calls. α(n) stays below 5 for any real input, so that is almost constant";

function specialReason(time: Cost, unionFind: boolean): string | undefined {
  if (time.random) {
    return "This is the average, not the worst case: it shuffles until the order happens to be right, about n! tries of n steps each. With bad luck it never ends.";
  }
  if (!unionFind) return undefined;
  if (time.alpha) return `Each find or union takes ${NEARLY_CONSTANT}.`;
  if (time.p === 1 && time.l === 0 && !time.x) {
    return `Setting up the n items takes O(n), once. After that, each find or union takes only ${NEARLY_CONSTANT}.`;
  }
  return undefined;
}

/** `code` must already have comments and strings blanked out. */
/** Past these sizes, blind tests were wrong more often than right. */
const MANY_LOOPS = 5;
const MANY_LINES = 30;
const STEP_HALVES = /\b(\w+) ?(?:\/\/?=|>>=|\*=|<<=) ?[1-9]\b|\b(\w+) ?= ?\(?\2 ?(?:\/\/?|>>|\*|<<) ?[1-9]\b/;

/** Python pasted with a brace language selected, or the other way round. */
function looksLikeOther(code: string, language: string): boolean {
  const python = /^[ \t]*(?:def|class|for|while|if|elif|else|with|try)\b[^\n{}]*:[ \t]*$/m.test(code);
  const braces = /[;{][ \t]*$/m.test(code);
  return language === "python" ? braces && !python : python && !braces;
}

function countLoops(region: Region): number {
  return region.loops.reduce((sum, loop) => sum + 1 + countLoops(loop.body), 0);
}

export function estimate(code: string, language: string): Estimate {
  const { fns, rest } = parseProgram(code, language);
  const params = new Set(fns.flatMap((fn) => fn.params));
  const estimator = new Estimator(fns, new Names(code, params, fns.length === 0), language);
  estimator.setWhole(code);

  const time = maxCost(estimator.top(rest), ...fns.map((fn) => estimator.fn(fn)));
  estimator.finish(time);
  const parts = [rest, ...fns.map((fn) => fn.body)].reduce((sum, region) => sum + countLoops(region), 0);
  const lines = code.split("\n").filter((line) => line.trim().length > 1).length;
  if (parts >= MANY_LOOPS || lines > MANY_LINES) {
    estimator.doubts.add("a program with this many parts, because one misread loop would change the answer");
  }
  if (time.l === 0 && !time.x && !time.digits && time.p % 1 === 0 && !time.alpha && parts > 1 && STEP_HALVES.test(code)) {
    estimator.doubts.add("something halves or doubles here, yet the total came out without a logarithm");
  }
  if (looksLikeOther(code, language)) {
    estimator.doubts.add(`the language: this does not look like ${language === "python" ? "Python" : "the one selected"}, so please check that setting`);
  }
  const reason = specialReason(time, fns.some((fn) => estimator.fn(fn).alpha));
  return {
    reason,
    time,
    space: estimator.space,
    loopDepth: Math.max(depthOf(rest), ...fns.map((fn) => depthOf(fn.body)), 0),
    recursive: estimator.recursive,
    notes: [...estimator.notes],
    doubts: [...estimator.doubts],
  };
}

/** Time for one named function and what it calls, ignoring the rest of the code. */
export function estimateFunction(code: string, language: string, name: string): Cost | null {
  const { fns } = parseProgram(code, language);
  const fn = fns.find((candidate) => candidate.name === name);
  if (!fn) return null;
  const params = new Set(fns.flatMap((each) => each.params));
  const estimator = new Estimator(fns, new Names(code, params, false), language);
  estimator.setWhole(code);
  return estimator.fn(fn);
}
