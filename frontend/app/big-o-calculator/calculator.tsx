"use client";

import { useState, type FormEvent } from "react";
import { BigOBadge } from "@/components/ui/big-o-badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { LANGUAGES, type LanguageId } from "@/lib/analysis/languages";
import { HEURISTIC_NOTICES, type HeuristicReason } from "@/lib/analysis/public-result";
import { SAMPLES } from "@/lib/analysis/samples";
import { PUBLIC_MAX_CODE_LENGTH } from "@/lib/limits";
import type { CodeAnalysis } from "@/lib/ai/types";

interface Result {
  analysis: CodeAnalysis;
  reason: HeuristicReason | null;
}

export function Calculator() {
  const [language, setLanguage] = useState<LanguageId>("python");
  const [code, setCode] = useState(SAMPLES.python[0].code);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tooLong = code.length > PUBLIC_MAX_CODE_LENGTH;

  function onLanguageChange(next: LanguageId) {
    // Swap the example along with the language, but never the visitor's own code.
    if (!code.trim() || code === SAMPLES[language][0].code) {
      setCode(SAMPLES[next][0].code);
    }
    setLanguage(next);
    setResult(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/analyze/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResult(data as Result);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "The analysis failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="space-y-3">
        <div className="max-w-xs">
          <Select
            label="Language"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as LanguageId)}
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </Select>
        </div>
        <label htmlFor="calculator-code" className="block text-sm text-ink-secondary">
          Your code
        </label>
        <textarea
          id="calculator-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          rows={14}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          className="w-full resize-y rounded-ds-md border border-line bg-surface-inset p-4 font-mono text-sm leading-6 text-ink-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={tooLong ? "text-sm text-destructive" : "text-sm text-ink-muted"}>
            {code.length.toLocaleString("en-US")} of{" "}
            {PUBLIC_MAX_CODE_LENGTH.toLocaleString("en-US")} characters
          </p>
          <Button type="submit" disabled={busy || tooLong || !code.trim()}>
            {busy ? "Analyzing..." : "Calculate complexity"}
          </Button>
        </div>
      </form>

      <div aria-live="polite">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {result && <ResultView result={result} />}
      </div>
    </div>
  );
}

function ResultView({ result: { analysis, reason } }: { result: Result }) {
  const findings = [
    { label: "Time complexity", finding: analysis.time },
    { label: "Space complexity", finding: analysis.space },
  ];

  return (
    <section
      aria-label="Result"
      className="space-y-4 rounded-ds-md border border-line bg-surface-panel/60 p-4 sm:p-5"
    >
      {reason ? (
        <p className="rounded-ds-sm border border-line-strong p-3 text-sm leading-6 text-ink-primary">
          {HEURISTIC_NOTICES[reason]} This result comes from the built-in heuristic
          analyzer, which reads loop and recursion patterns and can be wrong.
        </p>
      ) : (
        <p className="text-sm text-ink-muted">AI estimate. Check the reasoning yourself.</p>
      )}
      {analysis.syntaxError && (
        <p className="text-sm text-destructive">Possible syntax error: {analysis.syntaxError}</p>
      )}
      <dl className="space-y-3">
        {findings.map(({ label, finding }) => (
          <div key={label} className="space-y-1">
            <dt className="flex flex-wrap items-center gap-3 font-medium text-ink-primary">
              {label}
              <BigOBadge notation={finding.notation} tier={finding.tier} />
            </dt>
            <dd className="text-sm leading-6 text-ink-secondary">{finding.reason}</dd>
          </div>
        ))}
      </dl>
      <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-ink-secondary">
        {analysis.notes
          // The notice above already says why the heuristic answered.
          .filter((note) => !note.startsWith("AI provider unavailable"))
          .map((note) => (
            <li key={note}>{note}</li>
          ))}
      </ul>
    </section>
  );
}
