"use client";

import { useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { BigOBadge } from "@/components/ui/big-o-badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { analyzeCode } from "@/lib/analysis/engine";
import { LANGUAGES, type LanguageId } from "@/lib/analysis/languages";
import { HEURISTIC_NOTICES, type HeuristicReason } from "@/lib/analysis/public-result";
import { SAMPLES } from "@/lib/analysis/samples";
import { PUBLIC_MAX_CODE_LENGTH } from "@/lib/limits";
import { sameNotation } from "@/lib/complexity";
import type { CodeAnalysis } from "@/lib/ai/types";

const MeasurePanel = dynamic(() => import("./measure-panel").then((m) => m.MeasurePanel), {
  ssr: false,
});

interface Answer {
  /** The code this answers; the text box may have changed since. */
  code: string;
  language: LanguageId;
  analysis: CodeAnalysis;
}

interface SecondOpinion {
  analysis: CodeAnalysis;
  reason: HeuristicReason | null;
}

/** Below this the rules met something they could not follow. */
const SURE = 0.8;

export function Calculator() {
  const [language, setLanguage] = useState<LanguageId>("python");
  const [code, setCode] = useState(SAMPLES.python[0].code);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const tooLong = code.length > PUBLIC_MAX_CODE_LENGTH;

  function onLanguageChange(next: LanguageId) {
    // Swap the example along with the language, but never the visitor's own code.
    if (!code.trim() || code === SAMPLES[language][0].code) {
      setCode(SAMPLES[next][0].code);
    }
    setLanguage(next);
    setAnswer(null);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setAnswer({ code, language, analysis: analyzeCode({ code, language }) });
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
          <Button type="submit" disabled={tooLong || !code.trim()}>
            Calculate complexity
          </Button>
        </div>
      </form>

      <div aria-live="polite">{answer && <AnswerView answer={answer} />}</div>
    </div>
  );
}

function AnswerView({ answer: { code, language, analysis } }: { answer: Answer }) {
  const sure = analysis.confidence >= SURE;
  return (
    <section
      aria-label="Result"
      className="space-y-5 rounded-ds-md border border-line bg-surface-panel/60 p-4 sm:p-5"
    >
      {sure ? (
        <p className="text-sm text-ink-muted">
          Worked out by rules that read your code. No AI was used.
        </p>
      ) : (
        <p className="rounded-ds-sm border border-line-strong p-3 text-sm leading-6 text-ink-primary">
          Not sure about this one. The rules could not follow part of the code, so treat the answer
          as a best guess. The list below says which part.
        </p>
      )}
      <Findings analysis={analysis} />

      <div className="space-y-3 border-t border-line pt-4">
        <h2 className="font-display text-base font-semibold text-ink-primary">Check it with a timer</h2>
        {language === "javascript" ? (
          <MeasurePanel key={code} code={code} />
        ) : (
          <p className="text-sm leading-6 text-ink-muted">
            Timing works for JavaScript only, because that is what a browser can run.
          </p>
        )}
      </div>

      <div className="space-y-3 border-t border-line pt-4">
        <h2 className="font-display text-base font-semibold text-ink-primary">Ask AI too</h2>
        <AiOpinion key={`${language}:${code}`} code={code} language={language} analysis={analysis} />
      </div>
    </section>
  );
}

function AiOpinion({ code, language, analysis }: Answer) {
  const [busy, setBusy] = useState(false);
  const [opinion, setOpinion] = useState<SecondOpinion | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onAsk() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/analyze/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      if (!data.analysis) throw new Error();
      setOpinion(data as SecondOpinion);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "The AI did not answer. Try again.");
    } finally {
      setBusy(false);
    }
  }

  // The server falls back to these same rules, which would not be a second opinion.
  if (opinion?.reason) {
    return <p className="text-sm leading-6 text-ink-secondary">{HEURISTIC_NOTICES[opinion.reason]}</p>;
  }
  if (opinion) {
    const same = sameNotation(opinion.analysis.time.notation, analysis.time.notation);
    return (
      <div className="space-y-3">
        <p className="text-sm leading-6 text-ink-secondary">
          {same
            ? "The AI gives the same time complexity."
            : `The AI says ${opinion.analysis.time.notation} for time, not ${analysis.time.notation}. Compare the reasons before you trust either.`}
        </p>
        <Findings analysis={opinion.analysis} />
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm leading-6 text-ink-muted">
        This sends your code to our AI provider, Groq. It can be wrong too.
      </p>
      <Button type="button" variant="secondary" onClick={onAsk} disabled={busy}>
        {busy ? "Asking..." : "Get a second opinion"}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function Findings({ analysis }: { analysis: CodeAnalysis }) {
  const findings = [
    { label: "Time complexity", finding: analysis.time },
    { label: "Space complexity", finding: analysis.space },
  ];
  return (
    <div className="space-y-4">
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
        {analysis.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </div>
  );
}
