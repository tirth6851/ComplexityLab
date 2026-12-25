"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { timeOfFunction } from "@/lib/analysis/engine";
import { agrees, classify, type Growth, type Point } from "@/lib/measure/classify";
import {
  findRunnable,
  GROWING,
  INPUT_LABELS,
  keepsState,
  mainFunction,
  type InputKind,
} from "@/lib/measure/inputs";
import { measure, type Measurement } from "@/lib/measure/run";

const KINDS = Object.keys(INPUT_LABELS) as InputKind[];

/** Times the pasted JavaScript in the visitor's browser and compares the growth with the rules. */
export function MeasurePanel({ code }: { code: string }) {
  const [functions] = useState(() => findRunnable(code));
  const [name, setName] = useState(() => mainFunction(code, functions) ?? functions[0]?.name ?? "");
  const [kinds, setKinds] = useState<Record<string, InputKind>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Measurement | null>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  const params = functions.find((fn) => fn.name === name)?.params ?? [];
  const kindOf = (param: { name: string; kind: InputKind }) => kinds[`${name}.${param.name}`] ?? param.kind;
  const grows = params.some((param) => GROWING.has(kindOf(param)));

  async function onMeasure() {
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setResult(null);
    const outcome = await measure({ code, name, kinds: params.map(kindOf) }, controller.signal);
    if (running.current !== controller) return;
    setResult(outcome);
    setBusy(false);
  }

  if (functions.length === 0) {
    return (
      <p className="text-sm leading-6 text-ink-muted">
        Measuring needs a named function, such as <code>function sum(list) {"{ … }"}</code>.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-ink-secondary">
        Runs your function in this browser at growing sizes and times it. The code stays on your
        device and has no network access.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {functions.length > 1 && (
          <Select
            label="Function to time"
            value={name}
            disabled={busy}
            onChange={(e) => {
              setName(e.target.value);
              setResult(null);
            }}
          >
            {functions.map((fn) => (
              <option key={fn.name}>{fn.name}</option>
            ))}
          </Select>
        )}
        {params.map((param) => (
          <Select
            key={`${name}.${param.name}`}
            label={`Input for "${param.name}"`}
            value={kindOf(param)}
            disabled={busy}
            onChange={(e) => {
              setKinds({ ...kinds, [`${name}.${param.name}`]: e.target.value as InputKind });
              setResult(null);
            }}
          >
            {KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {INPUT_LABELS[kind]}
              </option>
            ))}
          </Select>
        ))}
      </div>
      {!grows && (
        <p className="text-sm text-ink-muted">Pick at least one input that grows with n.</p>
      )}
      <Button type="button" variant="secondary" onClick={onMeasure} disabled={busy || !grows}>
        {busy ? "Measuring..." : "Measure it"}
      </Button>
      <div aria-live="polite">
        {result && <Outcome result={result} code={code} name={name} />}
      </div>
    </div>
  );
}

function Outcome({ result, code, name }: { result: Measurement; code: string; name: string }) {
  const growth = classify(result.points, result.mode);
  if (result.error) {
    return (
      <p className="text-sm leading-6 text-destructive">
        The code stopped with an error: {result.error} Check that the inputs above fit the function.
      </p>
    );
  }
  if (!growth) {
    return (
      <p className="text-sm leading-6 text-ink-secondary">
        {result.stopped
          ? "The code was still running when the time limit was reached, so there are too few timings to compare."
          : "The code finished too quickly or too rarely to time. Try another input."}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm leading-6 text-ink-primary">
        <strong>Measured growth: {growth.label}.</strong> {growth.summary}
      </p>
      <Comparison growth={growth} code={code} name={name} />
      <GrowthChart points={result.points} />
      <details className="text-sm text-ink-secondary">
        <summary className="cursor-pointer">Show the timings</summary>
        <table className="mt-2 w-full max-w-sm text-left font-mono text-xs">
          <thead>
            <tr>
              <th className="py-1 font-medium">n</th>
              <th className="py-1 font-medium">Time per call</th>
            </tr>
          </thead>
          <tbody>
            {result.points.map((point) => (
              <tr key={point.n} className="border-t border-line">
                <td className="py-1">{point.n.toLocaleString("en-US")}</td>
                <td className="py-1">{duration(point.ms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Comparison({ growth, code, name }: { growth: Growth; code: string; name: string }) {
  const notation = timeOfFunction(code, "javascript", name);
  const match = notation && agrees(notation, growth);
  if (match === null) return null;
  if (!match && keepsState(code)) {
    return (
      <p className="text-sm leading-6 text-ink-secondary">
        The rules say {notation} for {name}. The code keeps data between calls, so later calls can be
        faster than the first, and the timings may show that instead.
      </p>
    );
  }
  return (
    <p className="text-sm leading-6 text-ink-secondary">
      {match
        ? `This fits the rules, which say ${notation} for ${name}.`
        : `This does not match the rules, which say ${notation} for ${name}. One of them is wrong, or this input is not the worst case. Compare the reasons before you trust either.`}
    </p>
  );
}

function duration(ms: number): string {
  if (ms >= 1) return `${ms.toFixed(1)} ms`;
  if (ms >= 0.001) return `${(ms * 1000).toFixed(1)} µs`;
  return `${(ms * 1e6).toFixed(0)} ns`;
}

const WIDTH = 360;
const HEIGHT = 200;
const PAD = { left: 64, right: 16, top: 12, bottom: 36 };

function GrowthChart({ points }: { points: Point[] }) {
  const maxN = points[points.length - 1].n;
  const maxMs = Math.max(...points.map((p) => p.ms));
  const x = (n: number) => PAD.left + (n / maxN) * (WIDTH - PAD.left - PAD.right);
  const y = (ms: number) => HEIGHT - PAD.bottom - (ms / maxMs) * (HEIGHT - PAD.top - PAD.bottom);
  const base = HEIGHT - PAD.bottom;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Time per call against n, up to ${duration(maxMs)} at n = ${maxN.toLocaleString("en-US")}`}
      className="w-full max-w-md font-mono text-[11px]"
    >
      {[0, 0.5, 1].map((part) => (
        <g key={part}>
          <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(maxMs * part)} y2={y(maxMs * part)} className="stroke-line" />
          <text x={PAD.left - 8} y={y(maxMs * part) + 4} textAnchor="end" className="fill-ink-muted">
            {part === 0 ? "0" : duration(maxMs * part)}
          </text>
        </g>
      ))}
      <polyline
        points={points.map((p) => `${x(p.n)},${y(p.ms)}`).join(" ")}
        fill="none"
        strokeWidth={2}
        strokeLinejoin="round"
        className="stroke-primary"
      />
      {points.map((p) => (
        <g key={p.n}>
          <circle cx={x(p.n)} cy={y(p.ms)} r={4} strokeWidth={2} className="fill-primary stroke-surface-panel" />
          <circle cx={x(p.n)} cy={y(p.ms)} r={12} fill="transparent">
            <title>{`n = ${p.n.toLocaleString("en-US")}: ${duration(p.ms)}`}</title>
          </circle>
        </g>
      ))}
      <text x={PAD.left} y={base + 18} className="fill-ink-muted">0</text>
      <text x={WIDTH - PAD.right} y={base + 18} textAnchor="end" className="fill-ink-muted">
        n = {maxN.toLocaleString("en-US")}
      </text>
    </svg>
  );
}
