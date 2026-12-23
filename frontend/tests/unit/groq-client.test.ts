import { afterEach, describe, expect, it, vi } from "vitest";
import { groqComplete, groqStream } from "@/lib/ai/groq-client";

const messages = [{ role: "user" as const, content: "hi" }];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stub(response: () => Response) {
  const fetchMock = vi.fn<typeof fetch>(async () => response());
  vi.stubGlobal("fetch", fetchMock);
  return () => JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as Record<string, unknown>;
}
const completion = () => Response.json({ choices: [{ message: { content: "{}" } }] });

describe("Groq request parameters", () => {
  it("defaults to gpt-oss-120b with brief, hidden reasoning in JSON mode", async () => {
    vi.stubEnv("GROQ_MODEL", undefined);
    const body = stub(completion);
    await groqComplete(messages, { responseFormat: { type: "json_object" } });
    expect(body()).toMatchObject({
      model: "openai/gpt-oss-120b",
      reasoning_effort: "low",
      include_reasoning: false,
      max_completion_tokens: 2048,
      response_format: { type: "json_object" },
    });
    // Not valid for GPT-OSS alongside include_reasoning.
    expect(body()).not.toHaveProperty("reasoning_format");
  });

  it("sends no reasoning parameters to other models", async () => {
    const body = stub(completion);
    await groqComplete(messages, { model: "some/other-model" });
    expect(body()).not.toHaveProperty("reasoning_effort");
    expect(body()).not.toHaveProperty("include_reasoning");
  });

  it("streams only answer text, never reasoning deltas", async () => {
    const sse = [
      { choices: [{ delta: { reasoning: "thinking" } }] },
      { choices: [{ delta: { content: "Hello" } }] },
      { choices: [], usage: { prompt_tokens: 3, completion_tokens: 9 } },
    ]
      .map((c) => `data: ${JSON.stringify(c)}\n\n`)
      .join("");
    stub(() => new Response(`${sse}data: [DONE]\n\n`));
    const onUsage = vi.fn();
    const out: string[] = [];
    for await (const text of groqStream(messages, { model: "openai/gpt-oss-120b", onUsage })) {
      out.push(text);
    }
    expect(out).toEqual(["Hello"]);
    expect(onUsage).toHaveBeenCalledWith(3, 9);
  });
});
