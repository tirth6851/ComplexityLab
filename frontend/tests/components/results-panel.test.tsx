import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ResultsPanel } from "@/components/analyzer/results-panel";
import { analyzeCode } from "@/lib/analysis/engine";
import { SAMPLES } from "@/lib/analysis/samples";

const analysis = analyzeCode({
  code: SAMPLES.typescript[0].code, // binary search â†’ O(log n)
  language: "typescript",
});

describe("ResultsPanel", () => {
  it("renders the idle call-to-action", () => {
    render(<ResultsPanel status="idle" analysis={null} />);
    expect(screen.getByText("Ready to analyze")).toBeInTheDocument();
  });

  it("renders an injected idle action only in the idle state", () => {
    const { rerender } = render(
      <ResultsPanel
        status="idle"
        analysis={null}
        idleAction={<button>Run first analysis</button>}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Run first analysis" }),
    ).toBeInTheDocument();

    rerender(
      <ResultsPanel
        status="done"
        analysis={analysis}
        idleAction={<button>Run first analysis</button>}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Run first analysis" }),
    ).not.toBeInTheDocument();
  });

  it("says who worked the answer out", () => {
    const { rerender } = render(<ResultsPanel status="done" analysis={analysis} />);
    expect(screen.getByText("Worked out by rules, no AI")).toBeInTheDocument();
    expect(screen.queryByText(/Not sure about this one/)).not.toBeInTheDocument();
    rerender(<ResultsPanel status="done" analysis={{ ...analysis, provider: "groq" }} />);
    expect(screen.getByText("AI answer")).toBeInTheDocument();
  });

  it("warns when the rules are not sure, but not about an AI answer", () => {
    const unsure = { ...analysis, confidence: 0.65 };
    const { rerender } = render(<ResultsPanel status="done" analysis={unsure} />);
    expect(screen.getByText(/Not sure about this one/)).toBeInTheDocument();
    rerender(<ResultsPanel status="done" analysis={{ ...unsure, provider: "groq" }} />);
    expect(screen.queryByText(/Not sure about this one/)).not.toBeInTheDocument();
  });

  it("renders the error state with the message", () => {
    render(
      <ResultsPanel status="error" analysis={null} error="Engine exploded" />,
    );
    expect(screen.getByText("Analysis failed")).toBeInTheDocument();
    expect(screen.getByText("Engine exploded")).toBeInTheDocument();
  });

  it("renders verdict readouts, gauges, timeline, and notes for a result", () => {
    render(<ResultsPanel status="done" analysis={analysis} />);

    // TIME verdict row (default active tab)
    expect(screen.getByText("TIME")).toBeInTheDocument();
    expect(screen.getAllByText("O(log n)").length).toBeGreaterThan(0);

    // growth timeline (svg with accessible label) â€” shown in time tab
    expect(
      screen.getByRole("img", { name: /growth curves/i }),
    ).toBeInTheDocument();

    // reasoning section heading â€” shown in time tab
    expect(screen.getByText("Reasoning")).toBeInTheDocument();
  });

  it("renders injected result actions", () => {
    render(
      <ResultsPanel
        status="done"
        analysis={analysis}
        actions={<button>Save analysis</button>}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Save analysis" }),
    ).toBeInTheDocument();
  });

  it("presents syntax errors as a failed analysis while keeping returned details", () => {
    render(
      <ResultsPanel
        status="done"
        analysis={{
          ...analysis,
          syntaxError: "Unexpected token near line 4",
        }}
      />,
    );

    expect(screen.getAllByText("Analysis failed").length).toBeGreaterThan(0);
    expect(screen.getByText("Syntax error detected")).toBeInTheDocument();
    expect(screen.getByText("Unexpected token near line 4")).toBeInTheDocument();
    expect(screen.getAllByText(analysis.time.notation).length).toBeGreaterThan(0);
  });
});

describe("ResultsPanel screen-reader announcements", () => {
  it("announces the verdict politely when analysis completes", () => {
    render(<ResultsPanel status="done" analysis={analysis} />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Analysis complete.");
    expect(status).toHaveTextContent(analysis.time.notation);
    expect(status).toHaveTextContent(analysis.space.notation);
  });

  it("announces failure assertively via role=alert", () => {
    render(
      <ResultsPanel
        status="error"
        analysis={null}
        error="Rate limit exceeded."
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Analysis failed. Rate limit exceeded.",
    );
  });

  it("keeps both live regions silent while idle", () => {
    render(<ResultsPanel status="idle" analysis={null} />);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(screen.getByRole("alert").textContent).toBe("");
  });
});


