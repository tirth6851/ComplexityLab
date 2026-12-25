"use client";

import { useState } from "react";
import { BigOBadge } from "@/components/ui/big-o-badge";
import { Button } from "@/components/ui/button";
import { HEURISTIC_NOTICES, type HeuristicReason } from "@/lib/analysis/public-result";
import type { LanguageId } from "@/lib/analysis/languages";
import { sameNotation } from "@/lib/complexity";
import type { CodeAnalysis } from "@/lib/ai/types";

interface AiOpinionProps {
  /** Signed-in and signed-out visitors have separate routes and limits. */
  endpoint: "/api/analyze" | "/api/analyze/public";
  code: string;
  language: LanguageId;
  /** The rules' answer, to compare with. */
  analysis: CodeAnalysis;
  /** Lets the visitor replace the rules' answer with the AI's. */
  onUse?: (analysis: CodeAnalysis) => void;
}

interface SecondOpinion {
  analysis: CodeAnalysis;
  reason: HeuristicReason | null;
}

/** Asks the AI only when pressed, and shows how its answer compares with the rules. */
export function AiOpinion({ endpoint, code, language, analysis, onUse }: AiOpinionProps) {
  const [busy, setBusy] = useState(false);
  const [opinion, setOpinion] = useState<SecondOpinion | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onAsk() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      if (!data.analysis) throw new Error();
      const answer = data.analysis as CodeAnalysis;
      setOpinion({
        analysis: answer,
        // Only the public route gives a reason; the other just returns the rules' answer.
        reason: "reason" in data ? data.reason : answer.provider === "mock" ? "ai_failed" : null,
      });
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
        {onUse && (
          <Button type="button" variant="secondary" size="sm" onClick={() => onUse(opinion.analysis)}>
            Use the AI&apos;s answer
          </Button>
        )}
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

export function Findings({ analysis }: { analysis: CodeAnalysis }) {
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
