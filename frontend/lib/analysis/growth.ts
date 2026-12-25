/**
 * Growth functions for Big-O classes. Used by the analyzer metrics (estimated
 * operations at a given input size) and the complexity-timeline chart.
 */

function normalize(notation: string): string {
  return notation.toLowerCase().replace(/\s+/g, "");
}

/** ln Γ(n+1) via Stirling — keeps factorial growth finite for display math. */
function logFactorial(n: number): number {
  if (n < 2) return 0;
  return n * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI * n);
}

/**
 * f(n) for a Big-O class. Exponential/factorial values are computed in log
 * space and capped so charts and formatting never overflow to Infinity.
 */
export function growthValue(notation: string, n: number): number {
  const size = Math.max(1, n);
  switch (normalize(notation)) {
    case "o(1)":
    case "o(c)":
      return 1;
    case "o(logn)":
      return Math.max(1, Math.log2(size));
    case "o(n)":
      return size;
    case "o(nlogn)":
      return size * Math.max(1, Math.log2(size));
    case "o(n²)":
    case "o(n^2)":
      return size ** 2;
    case "o(n³)":
    case "o(n^3)":
      return size ** 3;
    case "o(2ⁿ)":
    case "o(2^n)":
      return Math.min(2 ** Math.min(size, 1000), Number.MAX_VALUE);
    case "o(n!)":
      return Math.min(Math.exp(Math.min(logFactorial(size), 700)), Number.MAX_VALUE);
    default: {
      const steep = /^o\((?:n([²³⁴⁵⁶⁷⁸⁹])?·)?(?:(\d+)ⁿ|n!)\)$/.exec(normalize(notation));
      if (!steep) return productValue(normalize(notation), size);
      const front = notation.includes("·") ? "²³⁴⁵⁶⁷⁸⁹".indexOf(steep[1] ?? " ") + 2 : 0;
      const log = steep[2] ? size * Math.log(Number(steep[2])) : logFactorial(size);
      return Math.min(Math.exp(Math.min(log + front * Math.log(size), 700)), Number.MAX_VALUE);
    }
  }
}

/** Products such as n·m, n⁴, √n, n² log n and log² n, with every input of size n. */
function productValue(notation: string, size: number): number {
  const logs = /log[²2]/.test(notation) ? 2 : /log/.test(notation) ? 1 : 0;
  // α(n) is at most 4 for any input that fits in a computer, so it is left out.
  const poly = notation.replace(/log.*$/, "").replace("α(n)", "");
  if (poly === "o()" && logs === 0) return 1;
  const odd = /n\^(\d+\.\d+|\d\d+)/.exec(poly)?.[1];
  if (odd) return size ** Number(odd) * Math.max(1, Math.log2(size)) ** logs;
  const digit = /n\^?([2-9²³⁴⁵⁶⁷⁸⁹])/.exec(poly)?.[1] ?? "";
  const power = Number(digit) || "²³⁴⁵⁶⁷⁸⁹".indexOf(digit || " ") + 2;
  let value = /√n/.test(poly) ? Math.sqrt(size) : 1;
  if (digit) value *= size ** power;
  else if (/n[·*]?m/.test(poly)) value *= size ** 2;
  else if (/n√|[vm]\+|n/.test(poly.replace("√n", "")) || logs === 0) {
    value *= /√n/.test(poly) && !/n√/.test(poly) ? 1 : size;
  }
  return value * Math.max(1, Math.log2(size)) ** logs;
}

/** Compact human formatting: 999 → "999", 10400 → "~10.4K", 1e9 → "~1.0B". */
export function formatOps(value: number): string {
  if (!Number.isFinite(value)) return "10^300+";
  if (value < 1000) return `${Math.round(value)}`;
  const units = ["K", "M", "B", "T"];
  let v = value;
  for (const unit of units) {
    v /= 1000;
    if (v < 1000) return `~${v.toFixed(1)}${unit}`;
  }
  return `10^${Math.round(Math.log10(value))}`;
}
