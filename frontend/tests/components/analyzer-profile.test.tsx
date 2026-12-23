import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AnalyzerProfile } from "@/components/analyzer/profile-sync";

vi.mock("@/components/analyzer/code-editor", () => ({
  CodeEditor: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea
      data-testid="code-editor"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));
vi.mock("@/app/(app)/analyzer/actions", () => ({
  saveAnalysisAction: vi.fn(),
  saveSnippetAction: vi.fn(),
}));

import { AnalyzerWorkbench } from "@/components/analyzer/analyzer-workbench";
import { SaveActions } from "@/components/analyzer/save-actions";
import { SAMPLES } from "@/lib/analysis/samples";
import { mockProvider } from "@/lib/ai/providers/mock";

function deferredProfile() {
  let resolve!: (p: AnalyzerProfile) => void;
  const profile = new Promise<AnalyzerProfile>((r) => (resolve = r));
  return { profile, resolve };
}
const editor = () => screen.getByTestId("code-editor") as HTMLTextAreaElement;

describe("AnalyzerWorkbench with a streamed profile", () => {
  it("renders the editor while the profile is still loading, then applies the language", async () => {
    const { profile, resolve } = deferredProfile();
    await act(async () => void render(<AnalyzerWorkbench profile={profile} />));
    expect(editor().value).toBe(SAMPLES.typescript[0].code);

    await act(async () => resolve({ canSave: true, preferredLanguage: "python" }));
    expect(editor().value).toBe(SAMPLES.python[0].code);
    expect(screen.queryByText(/saving is unavailable/i)).toBeNull();
  });

  it("never replaces code the user already typed", async () => {
    const { profile, resolve } = deferredProfile();
    await act(async () => void render(<AnalyzerWorkbench profile={profile} />));
    fireEvent.change(editor(), { target: { value: "my code" } });
    await act(async () => resolve({ canSave: true, preferredLanguage: "python" }));
    expect(editor().value).toBe("my code");
  });

  it("says saving is unavailable when the database is down", async () => {
    const { profile, resolve } = deferredProfile();
    await act(async () => void render(<AnalyzerWorkbench profile={profile} />));
    await act(async () => resolve({ canSave: false, preferredLanguage: null }));
    expect(screen.getByText(/saving is unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Analyze" })).toBeEnabled();
  });

  it("disables both save buttons when saving is unavailable", async () => {
    const analysis = await mockProvider.analyze({ code: "x", language: "typescript" });
    render(<SaveActions analysis={analysis} code="x" language="typescript" disabled />);
    expect(screen.getByRole("button", { name: /save analysis/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /save snippet/i })).toBeDisabled();
  });
});
