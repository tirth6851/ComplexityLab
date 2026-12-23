import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Calculator } from "@/app/big-o-calculator/calculator";
import { analyzeCode } from "@/lib/analysis/engine";

afterEach(() => vi.unstubAllGlobals());

describe("Calculator", () => {
  it("says on the page when the heuristic analyzer answered", async () => {
    const analysis = analyzeCode({ code: "for x in y:\n    pass", language: "python" });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ analysis, reason: "daily_cap" })));
    render(<Calculator />);
    await userEvent.click(screen.getByRole("button", { name: "Calculate complexity" }));
    expect(await screen.findByText(/built-in heuristic\s+analyzer/)).toHaveTextContent(
      "Today's free AI analyses for all visitors are used up.",
    );
  });

  it("shows the server's error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "Too many analyses." }, { status: 429 })),
    );
    render(<Calculator />);
    await userEvent.click(screen.getByRole("button", { name: "Calculate complexity" }));
    expect(await screen.findByText("Too many analyses.")).toBeInTheDocument();
  });
});
