import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Calculator } from "@/app/big-o-calculator/calculator";
import { MeasurePanel } from "@/app/big-o-calculator/measure-panel";
import { analyzeCode } from "@/lib/analysis/engine";
import { measure } from "@/lib/measure/run";

vi.mock("@/lib/measure/run", () => ({ measure: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

const calculate = () => userEvent.click(screen.getByRole("button", { name: "Calculate complexity" }));
const type = (code: string) => fireEvent.change(screen.getByLabelText("Your code"), { target: { value: code } });

describe("Calculator", () => {
  it("answers in the browser without calling the server", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<Calculator />);
    type("def f(a):\n    for x in a:\n        for y in a:\n            print(x, y)");
    await calculate();
    expect(screen.getByRole("region", { name: "Result" })).toHaveTextContent("O(n²)");
    expect(screen.getByText(/No AI was used/)).toBeInTheDocument();
    expect(screen.getByText(/Timing works for JavaScript only/)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("says when it is not sure", async () => {
    render(<Calculator />);
    type("def f(n):\n    while not finished(n):\n        n = shuffle(n)\n    return n");
    await calculate();
    expect(screen.getByText(/Not sure about this one/)).toBeInTheDocument();
  });

  it("points out when the AI disagrees", async () => {
    const analysis = analyzeCode({ code: "def f(a):\n    return sorted(a)", language: "python" });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ analysis, reason: null })));
    render(<Calculator />);
    type("def f(a):\n    for x in a:\n        print(x)");
    await calculate();
    await userEvent.click(screen.getByRole("button", { name: "Get a second opinion" }));
    expect(await screen.findByText(/The AI says O\(n log n\) for time, not O\(n\)/)).toBeInTheDocument();
  });

  it("does not pass the rules off as a second opinion when AI is unavailable", async () => {
    const analysis = analyzeCode({ code: "x = 1", language: "python" });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ analysis, reason: "daily_cap" })));
    render(<Calculator />);
    await calculate();
    await userEvent.click(screen.getByRole("button", { name: "Get a second opinion" }));
    expect(
      await screen.findByText("Today's free AI analyses for all visitors are used up."),
    ).toBeInTheDocument();
  });

  it("shows the server's error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "Too many analyses." }, { status: 429 })),
    );
    render(<Calculator />);
    await calculate();
    await userEvent.click(screen.getByRole("button", { name: "Get a second opinion" }));
    expect(await screen.findByText("Too many analyses.")).toBeInTheDocument();
  });
});

describe("MeasurePanel", () => {
  const code = "function f(list) { for (const a of list) for (const b of list) g += a * b; }";
  const points = [16, 32, 64, 128, 256].map((n) => ({ n, ms: n / 100 }));
  const run = () => userEvent.click(screen.getByRole("button", { name: "Measure it" }));

  it("shows the measured growth and flags a mismatch with the rules", async () => {
    vi.mocked(measure).mockResolvedValue({ points, mode: "doubling", stopped: false });
    render(<MeasurePanel code={code} />);
    await run();
    expect(await screen.findByText(/Measured growth: O\(n\) or O\(n log n\)/)).toBeInTheDocument();
    expect(screen.getByText(/does not match the rules, which say O\(n²\) for f/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Time per call against n/ })).toBeInTheDocument();
  });

  it("compares only the timed function, and allows for caches", async () => {
    vi.mocked(measure).mockResolvedValue({ points, mode: "doubling", stopped: false });
    const { unmount } = render(
      <MeasurePanel code={`${code}\nfunction total(a) { let s = 0; for (const x of a) s += x; return s; }`} />,
    );
    await run();
    expect(await screen.findByText(/fits the rules, which say O\(n\) for total/)).toBeInTheDocument();
    unmount();
    render(<MeasurePanel code={`const memo = {};\n${code}`} />);
    await run();
    expect(await screen.findByText(/keeps data between calls/)).toBeInTheDocument();
  });

  it("survives half-typed code", () => {
    for (const broken of ["function f(a, [", "function f((", "const f = ({ a, b }, *) => {"]) {
      render(<MeasurePanel code={broken} />).unmount();
    }
  });

  it("explains errors and time-outs", async () => {
    vi.mocked(measure).mockResolvedValue({ points: [], mode: "doubling", stopped: false, error: "x is not defined" });
    render(<MeasurePanel code={code} />);
    await run();
    expect(await screen.findByText(/x is not defined/)).toBeInTheDocument();
    vi.mocked(measure).mockResolvedValue({ points: [], mode: "doubling", stopped: true });
    await run();
    expect(await screen.findByText(/still running when the time limit was reached/)).toBeInTheDocument();
  });

  it("needs an input that grows, and a named function", async () => {
    const { rerender } = render(<MeasurePanel code={code} />);
    await userEvent.selectOptions(screen.getByRole("combobox"), "small");
    expect(screen.getByRole("button", { name: "Measure it" })).toBeDisabled();
    rerender(<MeasurePanel key="2" code="let x = 1;" />);
    expect(screen.getByText(/needs a named function/)).toBeInTheDocument();
  });
});
