/**
 * Integration tests for AnalyzerWorkbench orchestration.
 *
 * Monaco can't run in jsdom so CodeEditor is stubbed with a plain <textarea>.
 * fetch is stubbed via vi.stubGlobal so network calls never hit the network.
 *
 * Covers: initial state, language switch, sample selection, the rules answering locally,
 * Ctrl/âŒ˜+Enter keyboard shortcut, AI second opinion and its errors.
 */

import { beforeEach, afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// â”€â”€ Module mocks (hoisted before imports) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// Monaco can't initialise in jsdom â€” stub CodeEditor with a textarea so tests
// can inspect the buffer value and trigger keyboard shortcuts.
vi.mock("@/components/analyzer/code-editor", () => ({
  CodeEditor: vi.fn(
    ({
      value,
      onChange,
      onRun,
    }: {
      value: string;
      onChange: (v: string) => void;
      onRun?: () => void;
    }) => (
      <textarea
        data-testid="code-editor"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") onRun?.();
        }}
      />
    ),
  ),
}));

vi.mock("@/components/analyzer/intro-strip", () => ({
  IntroStrip: vi.fn(() => null),
}));

vi.mock("@/components/analyzer/save-actions", () => ({
  SaveActions: vi.fn(() => <div data-testid="save-actions" />),
}));
vi.mock("@/lib/analysis/engine", () => ({ analyzeCode: vi.fn() }));
vi.mock("@/lib/execute/languages", () => ({
  isExecutable: (languageId: string) => languageId !== "typescript",
}));

// â”€â”€ Imports â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

import { AnalyzerWorkbench } from "@/components/analyzer/analyzer-workbench";
import { SaveActions } from "@/components/analyzer/save-actions";
import { analyzeCode } from "@/lib/analysis/engine";
import { SAMPLES } from "@/lib/analysis/samples";
import { MAX_CODE_LENGTH } from "@/lib/limits";
import type { CodeAnalysis } from "@/lib/ai/types";

// â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const MOCK_ANALYSIS: CodeAnalysis = {
  time: { notation: "O(n)", tier: "good", reason: "Single loop." },
  space: { notation: "O(1)", tier: "optimal", reason: "No extra allocation." },
  verdict: "Linear time, constant space.",
  notes: ["Consider a hash map for repeated lookups."],
  metrics: [],
  confidence: 0.9,
  provider: "mock",
};

const AI_ANALYSIS: CodeAnalysis = {
  ...MOCK_ANALYSIS,
  time: { notation: "O(n\u00b2)", tier: "poor", reason: "The AI saw two loops." },
  provider: "groq",
};

function mockAi(body: unknown, status = 200) {
  (global.fetch as Mock).mockResolvedValue({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  });
}

function askAi() {
  fireEvent.click(getAnalyzeButton());
  fireEvent.click(screen.getByRole("button", { name: "Get a second opinion" }));
}

function getAnalyzeButton() {
  return screen.getByRole("button", { name: "Analyze" });
}

// â”€â”€ Setup â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const ANALYSIS_TIMEOUT = 2000;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  vi.mocked(analyzeCode).mockReset().mockReturnValue(MOCK_ANALYSIS);
});
afterEach(() => {
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

// â”€â”€ Initial state and controls (fast, no fetch needed) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("AnalyzerWorkbench â€” initial state and controls", () => {
  it("renders the Analyze button and editor with the initial sample preloaded", () => {
    render(<AnalyzerWorkbench />);
    expect(getAnalyzeButton()).not.toBeDisabled();
    const editor = screen.getByTestId("code-editor") as HTMLTextAreaElement;
    expect(editor.value).toBe(SAMPLES.typescript[0].code);
  });

  it("language switch preserves the current code buffer", async () => {
    const user = userEvent.setup();
    render(<AnalyzerWorkbench initialLanguage="typescript" />);

    const initialCode = (screen.getByTestId("code-editor") as HTMLTextAreaElement).value;

    const langSelect = screen.getByRole("combobox", { name: /language/i });
    await user.selectOptions(langSelect, "python");

    // Code must be unchanged â€” switching language re-highlights, never clobbers.
    expect((screen.getByTestId("code-editor") as HTMLTextAreaElement).value).toBe(initialCode);
  });

  it("sample selection loads the chosen sample's code", async () => {
    const user = userEvent.setup();
    render(<AnalyzerWorkbench initialLanguage="typescript" />);

    const secondSample = SAMPLES.typescript[1];
    const sampleSelect = screen.getByRole("combobox", { name: /sample/i });
    await user.selectOptions(sampleSelect, secondSample.id);

    expect((screen.getByTestId("code-editor") as HTMLTextAreaElement).value).toBe(
      secondSample.code,
    );
  });
});

// â”€â”€ Analysis flow â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("AnalyzerWorkbench â€” analysis flow", () => {
  it("answers with the rules, without any network call", () => {
    render(<AnalyzerWorkbench />);
    fireEvent.click(getAnalyzeButton());
    expect(screen.getByText("Worked out by rules, no AI")).toBeInTheDocument();
    expect(screen.getAllByText("O(n)").length).toBeGreaterThan(0);
    expect(screen.getByTestId("save-actions")).toBeInTheDocument();
    expect(analyzeCode).toHaveBeenCalledWith({
      code: SAMPLES.typescript[0].code,
      language: "typescript",
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("asks the AI only when pressed, and can use its answer", async () => {
    mockAi({ analysis: AI_ANALYSIS });
    render(<AnalyzerWorkbench />);
    askAi();
    expect(await screen.findByText(/The AI says O\(n\u00b2\) for time, not O\(n\)/)).toBeInTheDocument();
    const [url, init] = (global.fetch as Mock).mock.calls[0];
    expect(url).toBe("/api/analyze");
    expect(JSON.parse(init.body)).toEqual({
      code: SAMPLES.typescript[0].code,
      language: "typescript",
    });
    // Until it is chosen, the rules' answer stays the one that gets saved.
    expect(vi.mocked(SaveActions).mock.lastCall?.[0].analysis).toEqual(MOCK_ANALYSIS);

    fireEvent.click(screen.getByRole("button", { name: "Use the AI's answer" }));
    expect(screen.getByText("AI answer")).toBeInTheDocument();
    expect(vi.mocked(SaveActions).mock.lastCall?.[0].analysis).toEqual(AI_ANALYSIS);

    fireEvent.click(getAnalyzeButton());
    expect(screen.getByText("Worked out by rules, no AI")).toBeInTheDocument();
  });

  it("does not pass the server's fallback off as an AI answer", async () => {
    mockAi({ analysis: MOCK_ANALYSIS });
    render(<AnalyzerWorkbench />);
    askAi();
    expect(await screen.findByText("The AI service did not answer.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use the AI's answer" })).not.toBeInTheDocument();
  });

  it("keeps the rules' answer when the AI request fails", async () => {
    mockAi({ error: "Rate limit exceeded." }, 429);
    render(<AnalyzerWorkbench />);
    askAi();
    expect(await screen.findByRole("button", { name: "Get a second opinion" })).toBeEnabled();
    expect(screen.getByText("Rate limit exceeded.")).toBeInTheDocument();
    expect(screen.getByText("Worked out by rules, no AI")).toBeInTheDocument();
  });

  it("explains code that is too large or that breaks the rules", () => {
    render(<AnalyzerWorkbench />);
    vi.mocked(analyzeCode).mockImplementationOnce(() => {
      throw new RangeError("boom");
    });
    fireEvent.click(getAnalyzeButton());
    expect(screen.getByRole("alert")).toHaveTextContent(/The rules could not read this code/);

    fireEvent.change(screen.getByTestId("code-editor"), {
      target: { value: "a".repeat(MAX_CODE_LENGTH + 1) },
    });
    fireEvent.click(getAnalyzeButton());
    expect(screen.getByRole("alert")).toHaveTextContent(/Code is too large/);
    expect(analyzeCode).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+Enter on the window triggers an analysis when idle", async () => {
    render(<AnalyzerWorkbench />);

    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true, bubbles: true });

    await waitFor(
      () => expect(screen.getAllByText(MOCK_ANALYSIS.time.notation).length).toBeGreaterThan(0),
      { timeout: ANALYSIS_TIMEOUT },
    );
    expect(analyzeCode).toHaveBeenCalledTimes(1);
  });

  it("prevents unsupported Analyzer to Playground handoff with a helpful message", async () => {
    render(<AnalyzerWorkbench initialLanguage="typescript" />);

    fireEvent.click(getAnalyzeButton());

    await waitFor(
      () => expect(screen.getByRole("button", { name: /open in playground/i })).toBeInTheDocument(),
      { timeout: ANALYSIS_TIMEOUT },
    );

    expect(screen.getByRole("button", { name: /open in playground/i })).toBeDisabled();
    expect(screen.getByText(/TypeScript is not supported in Playground yet/i)).toBeInTheDocument();
    expect(window.sessionStorage.getItem("cl-playground-handoff")).toBeNull();
  });
  it("passes full analyzer context to AI Chat", async () => {
    render(<AnalyzerWorkbench />);

    fireEvent.click(getAnalyzeButton());

    await waitFor(
      () => expect(screen.getByRole("button", { name: /chat with ai/i })).toBeInTheDocument(),
      { timeout: ANALYSIS_TIMEOUT },
    );

    fireEvent.click(screen.getByRole("button", { name: /chat with ai/i }));

    const handoff = JSON.parse(window.sessionStorage.getItem("cl-chat-handoff") ?? "{}");
    expect(handoff.initialMessage).toContain("Source code");
    expect(handoff.initialMessage).toContain("Language: typescript");
    expect(handoff.initialMessage).toContain("Time Complexity: O(n) - Single loop.");
    expect(handoff.initialMessage).toContain("Space Complexity: O(1) - No extra allocation.");
    expect(handoff.initialMessage).toContain("Verdict: Linear time, constant space.");
    expect(handoff.initialMessage).toContain("Confidence: 90%");
    expect(handoff.initialMessage).toContain("Optimization notes / warnings:");
    expect(handoff.initialMessage).toContain("Consider a hash map for repeated lookups.");
  });

  it("includes syntax errors in the AI Chat handoff context", async () => {
    vi.mocked(analyzeCode).mockReturnValue({
      ...MOCK_ANALYSIS,
      syntaxError: "Unexpected token near line 4",
    });
    render(<AnalyzerWorkbench />);

    fireEvent.click(getAnalyzeButton());

    await waitFor(
      () => expect(screen.getByRole("button", { name: /chat with ai/i })).toBeInTheDocument(),
      { timeout: ANALYSIS_TIMEOUT },
    );

    fireEvent.click(screen.getByRole("button", { name: /chat with ai/i }));

    const handoff = JSON.parse(window.sessionStorage.getItem("cl-chat-handoff") ?? "{}");
    expect(handoff.initialMessage).toContain("Syntax Error: Unexpected token near line 4");
  });
});



