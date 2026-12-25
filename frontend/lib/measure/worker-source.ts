/**
 * Runs inside a Web Worker inside a sandboxed frame. It is a string because it
 * must never be bundled with, or reach, the page's own code.
 */
export const WORKER_SOURCE = String.raw`
"use strict";
const report = self.postMessage.bind(self);
const clock = performance.now.bind(performance);
const quiet = () => {};
self.console = { log: quiet, info: quiet, warn: quiet, error: quiet, debug: quiet, table: quiet, time: quiet, timeEnd: quiet };

let seed = 42;
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const isPrime = (x) => {
  for (let i = 2; i * i <= x; i++) if (x % i === 0) return false;
  return x > 1;
};

const make = {
  array(n) {
    const a = Array.from({ length: n }, (_, i) => i + 1);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  },
  sorted: (n) => Array.from({ length: n }, (_, i) => i + 1),
  // A palindrome, so checks that stop at the first mismatch run to the end.
  string(n) {
    const half = Array.from({ length: Math.ceil(n / 2) }, () => String.fromCharCode(97 + Math.floor(random() * 26)));
    return half.concat(half.slice(0, Math.floor(n / 2)).reverse()).join("");
  },
  // A prime, so divisor searches cannot stop early.
  size(n, stepping) {
    if (stepping) return n;
    let x = n;
    while (x > 3 && !isPrime(x)) x--;
    return x;
  },
  grid: (n) => Array.from({ length: n }, () => Array.from({ length: n }, () => 1)),
  tree(n) {
    const nodes = Array.from({ length: n }, (_, i) => ({ val: i, value: i, left: null, right: null }));
    nodes.forEach((node, i) => {
      node.left = nodes[2 * i + 1] || null;
      node.right = nodes[2 * i + 2] || null;
    });
    return nodes[0] || null;
  },
  linked(n) {
    let head = null;
    for (let i = n; i > 0; i--) head = { val: i, value: i, next: head };
    return head;
  },
  graph: (n) => Array.from({ length: n }, (_, i) => [(i + 1) % n, (2 * i) % n]),
  missing: () => -1,
  zero: () => 0,
  last: (n) => n - 1,
  small: () => 3,
  callback: () => (a, b) => (b === undefined ? a : a - b),
  omit: () => undefined,
};
const CAPS = { size: 2 ** 28, grid: 2 ** 10, tree: 2 ** 16, linked: 2 ** 16, graph: 2 ** 16 };

self.onmessage = ({ data: { code, name, kinds } }) => {
  let sink;
  const points = [];
  const point = (n, ms) => {
    points.push({ n, ms });
    report({ type: "point", n, ms });
  };
  const build = (n, stepping) => kinds.map((kind) => make[kind](n, stepping));
  const finish = (mode) => report({ type: "done", mode, sink: typeof sink });
  let mode = "doubling";

  try {
    const fn = new Function(code + "\n;return " + name + ";")();
    if (typeof fn !== "function") throw new Error(name + " is not a function.");

    const probe = build(5, true);
    const before = JSON.stringify(probe);
    sink = fn(...probe);
    if (sink && typeof sink.then === "function") throw new Error("Async functions cannot be timed here.");
    let mutates = true;
    try {
      mutates = JSON.stringify(probe) !== before;
    } catch {
      // The code linked the input into a circle, so it did change it.
    }

    // Runs the call enough times for the clock to see it; returns ms per call.
    const time = (n, stepping) => {
      const limit = mutates ? Math.max(1, Math.floor(1e6 / n)) : 1e7;
      const shared = mutates ? null : build(n, stepping);
      const run = (reps) => {
        const inputs = mutates ? Array.from({ length: reps }, () => build(n, stepping)) : null;
        const start = clock();
        if (inputs) for (let i = 0; i < reps; i++) sink = fn(...inputs[i]);
        else for (let i = 0; i < reps; i++) sink = fn(...shared);
        return clock() - start;
      };
      let reps = 1;
      let took = run(reps);
      while (took < 8 && reps < limit) {
        reps = Math.min(limit, took < 1 ? reps * 8 : Math.ceil((reps * 10) / took));
        took = run(reps);
      }
      if (took < 1) return 0;
      if (took > 60) return took / reps;
      return Math.min(took, run(reps), run(reps)) / reps;
    };

    const cap = Math.min(...kinds.map((kind) => CAPS[kind] || 2 ** 17));
    const started = clock();
    const outOfTime = (ms) => clock() - started > ms;

    // Let the engine finish optimising before anything is recorded.
    const warmUntil = clock() + 40;
    const warm = mutates ? null : build(6, true);
    while (clock() < warmUntil) sink = fn(...(warm || build(6, true)));

    // n! is hopeless by n = 16, so look for a steep climb one step at a time first.
    let before12 = 0;
    for (let n = 5; n <= 12 && mode === "doubling"; n++) {
      const inputs = build(n, true);
      const start = clock();
      sink = fn(...inputs);
      const ms = clock() - start;
      if (ms > 5 && before12 > 0.5 && ms / before12 > 1.5) mode = "stepping";
      before12 = ms;
    }

    let previous = 0;
    for (let n = 8; mode === "doubling" && n <= cap && !outOfTime(3500); n *= 2) {
      const ms = time(n, false);
      if (n >= 16 && previous > 0 && ms / previous > 24) {
        mode = "stepping";
        break;
      }
      if (n >= 16 && ms > 0) point(n, ms);
      const ratio = previous > 0 ? ms / previous : 2;
      previous = ms;
      if (ms > 120 || ms * ratio > 700) break;
    }

    if (mode === "stepping") {
      points.length = 0;
      report({ type: "restart" });
      const steppingFrom = clock();
      for (let n = 4; n <= 40 && clock() - steppingFrom < 2500; n++) {
        const ms = time(n, true);
        if (ms > 0) point(n, ms);
        if (ms > 90) break;
      }
    }
    finish(mode);
  } catch (error) {
    // Running out of stack ends the test; the sizes before it still count.
    if (error instanceof RangeError && points.length >= 4) finish(mode);
    else report({ type: "error", message: String((error && error.message) || error).slice(0, 200) });
  }
};
`;
