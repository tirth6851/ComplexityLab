/**
 * Splits source into functions and nested loops with plain text scanning. Not a
 * real parser: it covers how the seven supported languages are normally written.
 */
export interface Loop {
  /** The loop's own line, e.g. "for i in range(n)" or "for (let i = 0; i < n; i++)". */
  header: string;
  body: Region;
  /** Exact source text, used to look at an outer loop without this one. */
  raw: string;
  /** Builds a new collection (comprehension, .map, .filter). */
  allocates?: boolean;
}

export interface Region {
  /** Text directly in this region, with nested loops cut out. */
  own: string;
  /** Everything, nested loops included. */
  text: string;
  loops: Loop[];
}

export interface Fn {
  name: string;
  params: string[];
  body: Region;
  memoized: boolean;
}

/** Nesting beyond this is treated as flat text, which bounds the work on hostile input. */
export const MAX_NESTING = 40;

const OPEN = "([{";
const CLOSE = ")]}";

/** Index of the matching closer for every opener; unmatched openers map to the end. */
function matchBrackets(src: string): Int32Array {
  const match = new Int32Array(src.length).fill(-1);
  const stack: number[] = [];
  for (let i = 0; i < src.length; i++) {
    if (OPEN.includes(src[i])) stack.push(i);
    else if (CLOSE.includes(src[i])) {
      const open = stack.pop();
      if (open !== undefined) match[open] = i;
    }
  }
  for (const open of stack) match[open] = src.length;
  return match;
}

export function splitTop(text: string, separator = ","): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (OPEN.includes(ch)) depth++;
    else if (CLOSE.includes(ch)) depth--;
    else if (ch === separator && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function paramNames(text: string, language: string): string[] {
  return splitTop(text)
    .map((param) => {
      const plain = param.split("=")[0].trim();
      if (language === "java" || language === "cpp") {
        return plain.match(/(\w+)\s*(?:\[\s*\])*$/)?.[1];
      }
      return plain.replace(/^(?:&?\s*mut\s+|\.\.\.|\*+)/, "").match(/^[\w$]+/)?.[0];
    })
    .filter((name): name is string => !!name && name !== "self" && name !== "this");
}

const NOT_A_FUNCTION =
  /^(?:if|for|while|switch|catch|function|func|fn|match|return|else|do|new|synchronized|using|with|sizeof)$/;

/* ------------------------------ Python ------------------------------ */

const indentOf = (line: string) => line.length - line.trimStart().length;

/** Joins lines while a bracket is open, so one statement is one line. */
function joinContinuations(code: string): string[] {
  const out: string[] = [];
  let depth = 0;
  for (const line of code.split("\n")) {
    if (depth > 0 && out.length) out[out.length - 1] += ` ${line.trim()}`;
    else out.push(line);
    for (const ch of line) {
      if (OPEN.includes(ch)) depth++;
      else if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1);
    }
  }
  return out;
}

/** End of a compound-statement header: the first colon outside brackets. */
function headerColon(line: string): number {
  let depth = 0;
  for (let i = 0; i < line.length; i++) {
    if (OPEN.includes(line[i])) depth++;
    else if (CLOSE.includes(line[i])) depth--;
    else if (line[i] === ":" && depth === 0) return i;
  }
  return line.length;
}

function blockAfter(lines: string[], at: number): { body: string[]; next: number } {
  const colon = headerColon(lines[at]);
  const inline = lines[at].slice(colon + 1).trim();
  const indent = indentOf(lines[at]);
  let next = at + 1;
  while (next < lines.length && indentOf(lines[next]) > indent) next++;
  const body = lines.slice(at + 1, next);
  if (inline) body.unshift(`${" ".repeat(indent + 1)}${inline}`);
  return { body, next };
}

/** Index of a top-level " for " inside a bracket, or -1. */
function topLevelFor(text: string, from = 0): number {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (OPEN.includes(text[i])) depth++;
    else if (CLOSE.includes(text[i])) depth--;
    else if (depth === 0 && i >= from && text.startsWith(" for ", i)) return i;
  }
  return -1;
}

function expandComprehensions(line: string, loops: Loop[], level: number): string {
  if (level > MAX_NESTING || !line.includes(" for ")) return line;
  const match = matchBrackets(line);
  let own = "";
  let i = 0;
  while (i < line.length) {
    const close = match[i];
    if (close < 0) {
      own += line[i++];
      continue;
    }
    const inner = line.slice(i + 1, close);
    const at = topLevelFor(inner);
    if (at < 0) {
      own += line[i] + expandComprehensions(inner, loops, level + 1) + (line[close] ?? "");
    } else {
      const clauses: string[] = [];
      let start = at;
      while (start >= 0 && clauses.length < MAX_NESTING) {
        const end = topLevelFor(inner, start + 1);
        clauses.push(inner.slice(start + 1, end < 0 ? undefined : end));
        start = end;
      }
      const conditions: string[] = [];
      const headers = clauses.map((clause) => {
        const [head, ...tests] = clause.split(/ if /);
        conditions.push(...tests);
        return head;
      });
      const element = [inner.slice(0, at), ...conditions].join("\n");
      const elementLoops: Loop[] = [];
      let region: Region = {
        own: expandComprehensions(element, elementLoops, level + 1),
        text: element,
        loops: elementLoops,
      };
      const collects =
        line[i] !== "(" || /\b(?:sorted|list|set|tuple|dict|Counter|join)$/.test(own);
      for (const header of headers.reverse()) {
        region = {
          own: "",
          text: inner,
          loops: [{ header, body: region, raw: inner, allocates: collects }],
        };
      }
      loops.push(...region.loops);
      own += line[i] + (line[close] ?? "");
    }
    i = close + 1;
  }
  return own;
}

function pythonRegion(lines: string[], level = 0): Region {
  const own: string[] = [];
  const loops: Loop[] = [];
  let i = 0;
  while (i < lines.length) {
    if (level < MAX_NESTING && /^\s*(?:async )?(?:for|while)\b/.test(lines[i])) {
      const { body, next } = blockAfter(lines, i);
      const header = lines[i].slice(0, headerColon(lines[i])).trim();
      loops.push({
        header,
        body: pythonRegion(body, level + 1),
        raw: lines.slice(i, next).join("\n"),
      });
      i = next;
    } else {
      own.push(expandComprehensions(lines[i], loops, 0));
      i++;
    }
  }
  return { own: own.join("\n"), text: lines.join("\n"), loops };
}

function pythonFunctions(lines: string[], fns: Fn[], level = 0): string[] {
  const rest: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const def = lines[i].match(/^\s*(?:async )?def\s+(\w+)\s*\(/);
    if (!def || level > MAX_NESTING) {
      rest.push(lines[i++]);
      continue;
    }
    const { body, next } = blockAfter(lines, i);
    const open = lines[i].indexOf("(");
    const close = matchBrackets(lines[i])[open];
    const memoized = /@(?:functools\.)?(?:lru_)?cache/.test(rest[rest.length - 1] ?? "");
    const inner = pythonFunctions(body, fns, level + 1);
    fns.push({
      name: def[1],
      params: paramNames(lines[i].slice(open + 1, close), "python"),
      body: pythonRegion(inner),
      memoized,
    });
    i = next;
  }
  return rest;
}

/* -------------------------- Brace languages ------------------------- */

const skipSpace = (src: string, i: number) => {
  while (i < src.length && /\s/.test(src[i])) i++;
  return i;
};

/** Range of the statement or block starting at i. */
function statementAt(
  src: string,
  start: number,
  match: Int32Array,
  newlineEnds: boolean,
  level = 0,
): { from: number; to: number; next: number } {
  const i = skipSpace(src, start);
  if (src[i] === "{") return { from: i + 1, to: match[i], next: match[i] + 1 };
  const nested = /^(?:if|for|while)\s*\(/.exec(src.slice(i, i + 12));
  if (nested && level < MAX_NESTING) {
    const close = match[i + nested[0].length - 1];
    let end = statementAt(src, close + 1, match, newlineEnds, level + 1).next;
    const otherwise = skipSpace(src, end);
    if (src.startsWith("else", otherwise)) {
      end = statementAt(src, otherwise + 4, match, newlineEnds, level + 1).next;
    }
    return { from: i, to: end, next: end };
  }
  let j = i;
  while (j < src.length && src[j] !== ";" && src[j] !== "}" && !(newlineEnds && src[j] === "\n")) {
    j = match[j] >= 0 ? match[j] + 1 : j + 1;
  }
  const end = Math.min(j + (src[j] === "}" ? 0 : 1), src.length);
  return { from: i, to: end, next: end };
}

const FUNCTIONAL =
  "forEach|map|filter|reduce|flatMap|some|every|find|findIndex|anyMatch|allMatch|for_each|fold|any|all|position";

function braceRegion(src: string, language: string, level = 0): Region {
  if (level > MAX_NESTING) return { own: src, text: src, loops: [] };
  const match = matchBrackets(src);
  const bare = language === "go" || language === "rust";
  const newlineEnds = language === "javascript" || language === "typescript";
  const re = new RegExp(`\\b(for|while|do|loop)\\b|\\.(${FUNCTIONAL})\\s*\\(`, "g");
  const loops: Loop[] = [];
  let own = "";
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(src))) {
    const at = m.index;
    if (at < last) continue;
    let header: string;
    let from: number;
    let to: number;
    let next: number;
    let allocates = false;

    if (m[2]) {
      const receiver = src.slice(Math.max(last, at - 120), at);
      const isIterator = /iter|chars|bytes|windows|lines|\.\.|(?:map|filter|enumerate|rev|zip)\s*\([^\n]*\)$/.test(receiver);
      if (language === "cpp" || language === "go" || (language === "rust" && !isIterator)) continue;
      if (language === "java" && /^(?:find|map)$/.test(m[2]) && !receiver.includes("stream")) continue;
      const open = at + m[0].length - 1;
      header = `${/^(?:reduce|fold)$/.test(m[2]) ? "fold" : "each"} ${receiver.match(/(?:\[[^[\]]*\]|[\w$.]+(?:\(\))?)$/)?.[0] ?? receiver.slice(-40)}`;
      from = open + 1;
      to = match[open];
      next = to + 1;
      allocates = newlineEnds && /^(?:map|filter|flatMap)$/.test(m[2]);
    } else if (m[1] === "do") {
      const block = skipSpace(src, at + 2);
      if (src[block] !== "{") continue;
      from = block + 1;
      to = match[block];
      const tail = /^\s*while\s*\(/.exec(src.slice(to + 1, to + 40));
      const open = tail ? to + tail[0].length : -1;
      header = tail ? `while (${src.slice(open + 1, match[open])})` : "while (true)";
      next = tail ? match[open] + 1 : to + 1;
    } else if (bare) {
      let brace = at + m[1].length;
      while (brace < src.length && src[brace] !== "{") {
        brace = match[brace] >= 0 ? match[brace] + 1 : brace + 1;
      }
      header = src.slice(at, brace).trim();
      // "impl Trait for Type" is not a loop.
      if (language === "rust" && m[1] === "for" && !/\bin\b/.test(header)) continue;
      from = brace + 1;
      to = brace < src.length ? match[brace] : src.length;
      next = to + 1;
    } else {
      if (m[1] === "loop") continue;
      const open = skipSpace(src, at + m[1].length);
      if (src[open] !== "(") continue;
      header = `${m[1]} (${src.slice(open + 1, match[open])})`;
      ({ from, to, next } = statementAt(src, match[open] + 1, match, newlineEnds));
    }

    own += `${src.slice(last, at)}${m[2] ? `.${m[2]}()` : " "}`;
    loops.push({
      header,
      body: braceRegion(src.slice(from, to), language, level + 1),
      raw: src.slice(at, next),
      allocates,
    });
    last = Math.min(next, src.length);
    re.lastIndex = last;
  }
  return { own: own + src.slice(last), text: src, loops };
}

function functionPatterns(language: string): RegExp {
  switch (language) {
    case "go":
      return /\bfunc\s+(?:\([^()]*\)\s*)?(\w+)\s*\(|\b(\w+)\s*:?=\s*func\s*\(/g;
    case "rust":
      return /\bfn\s+(\w+)\s*(?:<[^()]{0,80}>)?\s*\(/g;
    case "cpp":
      return /\b(\w+)\s*=\s*\[[^\]]{0,60}\]\s*\(|\b([A-Za-z_]\w*)\s*\(/g;
    case "java":
      return /\b([A-Za-z_]\w*)\s*\(/g;
    default:
      return /(?<![\w$])([\w$]+)\s*(?::[^=\n]{0,120})?=\s*(?:async\s*)?(?:function\b\s*[\w$]*\s*)?(?=\(|[\w$]+\s*=>)|(?<![\w$])([\w$]+)\s*(?:<[^()]{0,60}>)?\s*\(/g;
  }
}

function braceFunctions(src: string, language: string, fns: Fn[], level = 0): string {
  if (level > MAX_NESTING) return src;
  const match = matchBrackets(src);
  const re = functionPatterns(language);
  let rest = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const name = m[1] ?? m[2];
    const script = language === "javascript" || language === "typescript";
    const assigned = script && m[1] !== undefined;
    const end = m.index + m[0].length;
    let params: string;
    let after: number;

    if (assigned && src[end] !== "(") {
      const single = /^([\w$]+)\s*=>/.exec(src.slice(end, end + 80));
      if (!single) continue;
      params = single[1];
      after = end + single[0].length;
    } else {
      const open = assigned ? end : end - 1;
      const close = match[open];
      params = src.slice(open + 1, close);
      after = close + 1;
      if (assigned) {
        const arrow = /^\s*(?::[^={]{0,120})?=>/.exec(src.slice(after, after + 140));
        if (arrow) after += arrow[0].length;
        else if (!/function/.test(m[0])) {
          re.lastIndex = m.index + name.length;
          // Retry the same spot as a plain call or declaration.
          continue;
        }
      }
    }
    if (NOT_A_FUNCTION.test(name) || src[m.index - 1] === ".") continue;
    // "while (!isSorted(a)) {" calls isSorted; the brace belongs to the loop.
    if (/\b(?:if|while|for|switch|return)\b[^;{}\n]*$/.test(src.slice(Math.max(0, m.index - 200), m.index))) continue;

    let from: number;
    let to: number;
    let next: number;
    const isArrow = assigned && !/function/.test(m[0]);
    const tail = isArrow
      ? /^\s*\{/.exec(src.slice(after, after + 40))
      : /^\s*(?:const\b\s*|noexcept\s*|throws\s[\w\s,.]{0,80}|:\s*[^{;=]{0,120}|->\s*[^{;]{0,120}|[[\]\w*.,\s()]{1,80})?\{/.exec(
          src.slice(after, after + 240),
        );
    if (tail) {
      const brace = after + tail[0].length - 1;
      from = brace + 1;
      to = match[brace];
      next = to + 1;
    } else if (isArrow) {
      ({ from, to, next } = statementAt(src, after, match, true));
    } else continue;

    const inner = braceFunctions(src.slice(from, to), language, fns, level + 1);
    fns.push({
      name,
      params: paramNames(params, language),
      body: braceRegion(inner, language),
      memoized: false,
    });
    rest += `${src.slice(last, m.index)};`;
    last = Math.min(next, src.length);
    re.lastIndex = last;
  }
  return rest + src.slice(last);
}

const SMALL_SIZE = /(?:len\(\w+\)|[\w.]+\.(?:length|size\(\)|len\(\))|\bn|\bsize) ?(?:<=?|==?=?) ?\d{1,2}/.source;

/** Characters in a base case worth reading; longer ones are ordinary code. */
const MAX_TINY_CASE = 1_500;

/** Work done only when the input is tiny, such as a recursion's base case, does not grow. */
function dropTinyCases(code: string, language: string): string {
  const size = new RegExp(SMALL_SIZE);
  const tiny = (test: string, block: string): boolean => {
    if (block.length > MAX_TINY_CASE) return false;
    const end = block.lastIndexOf("return");
    if (end < 0 || /[{}]/.test(block.slice(end)) || (language === "python" && block.slice(end).trimEnd().includes("\n"))) return false;
    // Only loops over the thing that was measured are known to be short.
    const measured = size.exec(test)?.[0].match(/\w+(?=\)|\.|$)|^\w+/)?.[0] ?? "";
    const headers = block.match(/\b(?:for|while)\b[^\n{]{0,120}/g) ?? [];
    const own = new RegExp(`\\b(?:${measured}|n|size)\\b(?!\\[)`);
    return headers.length > 0 && headers.every((header) => own.test(header));
  };
  if (language === "python") {
    return code.replace(
      new RegExp(`^([ \\t]*)if ${SMALL_SIZE}:[ ]*\\n((?:\\1[ \\t]+[^\\n]*\\n?)+)`, "gm"),
      (all, indent: string, block: string) =>
        tiny(all, block) ? `${indent}if n < 2:\n${indent}    return\n` : all,
    );
  }
  const match = matchBrackets(code);
  let out = "";
  let last = 0;
  for (const m of code.matchAll(new RegExp(`\\bif ?\\(? ?${SMALL_SIZE} ?\\)? ?\\{`, "g"))) {
    const open = m.index + m[0].length - 1;
    if (open < last || match[open] - open > MAX_TINY_CASE) continue;
    if (!tiny(m[0], code.slice(open + 1, match[open]))) continue;
    out += `${code.slice(last, open + 1)} return; `;
    last = match[open];
  }
  return out + code.slice(last);
}

/** Named functions, plus whatever code sits outside them. */
export function parseProgram(source: string, language: string): { fns: Fn[]; rest: Region } {
  const code = dropTinyCases(source, language);
  const fns: Fn[] = [];
  if (language === "python") {
    const rest = pythonFunctions(joinContinuations(code), fns);
    return { fns, rest: pythonRegion(rest) };
  }
  const rest = braceFunctions(code, language, fns);
  return { fns, rest: braceRegion(rest, language) };
}
