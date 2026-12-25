import { clampAiWidth } from "../src/ui/ai-dock";
import { describe, expect, it } from "vitest";
import { geminiContents, geminiTurn } from "../src/ai/gemini";
import { chatMessages, chatTurn, responsesInput, responsesTurn } from "../src/ai/openai";
import { portable, type Msg } from "../src/ai/provider";
import { PROVIDERS, providerSpec, rankModels } from "../src/ai/providers";
import { localBody, normalizeBase } from "../src/ai/local";
// @ts-expect-error plain JavaScript module of the preview Worker
import { aiTarget } from "../../../deploy/preview/ai-relay.mjs";

const loop: Msg[] = [
  { role: "user", content: [{ type: "text", text: "fix it" }] },
  {
    role: "assistant",
    content: [
      { type: "text", text: "Reading." },
      { type: "tool_use", id: "c1", name: "read_file", input: { path: "a.glot" } },
    ],
  },
  {
    role: "user",
    content: [{ type: "tool_result", tool_use_id: "c1", content: '{"content":"x"}' }],
  },
];

describe("OpenAI Responses", () => {
  it("sends calls and outputs as items and reads function calls back", () => {
    const items = responsesInput(loop) as Record<string, unknown>[];
    expect(items.map((i) => i.type ?? i.role)).toEqual([
      "user",
      "assistant",
      "function_call",
      "function_call_output",
    ]);
    expect(items[2]).toMatchObject({ call_id: "c1", arguments: '{"path":"a.glot"}' });
    const turn = responsesTurn({
      model: "gpt-x",
      output: [
        { type: "reasoning", id: "r1" } as never,
        { type: "function_call", call_id: "c2", name: "compile_check", arguments: '{"path":"a"}' },
      ],
    });
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.content[1]).toMatchObject({ type: "tool_use", id: "c2", input: { path: "a" } });
    expect(responsesInput([{ role: "assistant", content: turn.content }])[0]).toEqual({
      type: "reasoning",
      id: "r1",
    });
  });
});

describe("Chat Completions (DeepSeek)", () => {
  it("maps tool calls, tool messages and broken arguments", () => {
    const m = chatMessages("sys", loop) as Record<string, unknown>[];
    expect(m.map((x) => x.role)).toEqual(["system", "user", "assistant", "tool"]);
    expect(m[2]).toMatchObject({ content: "Reading.", tool_calls: [{ id: "c1" }] });
    const turn = chatTurn({
      model: "deepseek-v4-pro",
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            content: null,
            reasoning_content: "think",
            tool_calls: [{ id: "c3", function: { name: "list_files", arguments: "{bad" } }],
          },
        },
      ],
    });
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.content).toContainEqual({
      type: "tool_use",
      id: "c3",
      name: "list_files",
      input: {},
    });
    expect(chatMessages("s", [{ role: "assistant", content: turn.content }])[1]).toMatchObject({
      reasoning_content: "think",
    });
  });
});

describe("Gemini", () => {
  it("answers function calls by name and keeps model parts as sent", () => {
    const c = geminiContents(loop) as { role: string; parts: Record<string, unknown>[] }[];
    expect(c.map((x) => x.role)).toEqual(["user", "model", "user"]);
    expect(c[2]!.parts[0]).toEqual({
      functionResponse: { id: "c1", name: "read_file", response: { content: "x" } },
    });
    const part = { functionCall: { name: "list_files", args: {} }, thoughtSignature: "sig" };
    const turn = geminiTurn({ candidates: [{ content: { parts: [part] } }] }, "gemini-x");
    expect(turn.stopReason).toBe("tool_use");
    const again = geminiContents([{ role: "assistant", content: turn.content }]) as {
      parts: unknown[];
    }[];
    expect(again[0]!.parts[0]).toBe(part);
  });
});

describe("providers", () => {
  it("ranks listed models: preferred family first, newest first", () => {
    const g = providerSpec("gemini");
    expect(
      rankModels(g, ["gemini-3.2-flash", "gemini-3.2-pro", "gemini-3.10-pro", "embedding-1"]),
    ).toEqual(["gemini-3.10-pro", "gemini-3.2-pro", "gemini-3.2-flash", "embedding-1"]);
    expect(PROVIDERS.map((p) => p.id)).toEqual([
      "free",
      "anthropic",
      "openai",
      "gemini",
      "deepseek",
      "local",
    ]);
  });

  it("keeps only portable blocks when the provider changes", () => {
    const kept = portable([
      {
        role: "assistant",
        content: [
          { type: "reasoning", text: "x" },
          { type: "text", text: "a", gemini: {} },
        ],
      },
      { role: "assistant", content: [{ type: "openai_item", item: {} }] },
    ]);
    expect(kept).toEqual([{ role: "assistant", content: [{ type: "text", text: "a" }] }]);
  });

  it("relays only fixed provider routes", () => {
    expect(aiTarget("/api/ai/openai/responses")).toBe("https://api.openai.com/v1/responses");
    expect(aiTarget("/api/ai/deepseek/chat/completions")).toBe(
      "https://api.deepseek.com/chat/completions",
    );
    expect(aiTarget("/api/ai/openai/files")).toBeNull();
    expect(aiTarget("/api/ai/evil/x")).toBeNull();
  });
});

describe("local AI (OpenAI-compatible server)", () => {
  it("accepts plain http(s) addresses only and drops the trailing slash", () => {
    expect(normalizeBase(" http://localhost:11434/v1/ ")).toBe("http://localhost:11434/v1");
    expect(normalizeBase("https://ai.example.org/v1")).toBe("https://ai.example.org/v1");
    expect(normalizeBase("ftp://x/v1")).toBeNull();
    expect(normalizeBase("http://u:p@localhost/v1")).toBeNull();
    expect(normalizeBase("not a url")).toBeNull();
  });

  it("sends Chat Completions without streaming and leaves out an empty tool list", () => {
    const none = localBody("qwen3", "sys", loop, []);
    expect(none).toMatchObject({ model: "qwen3", stream: false });
    expect("tools" in none).toBe(false);
    const withTool = localBody("qwen3", "sys", loop, [
      { name: "read_file", description: "d", input_schema: { type: "object" } } as never,
    ]);
    expect(withTool.tools?.[0]).toMatchObject({
      type: "function",
      function: { name: "read_file" },
    });
  });
});

describe("AI drawer width", () => {
  it("keeps the drawer at least 280 px and leaves 560 px for editor and chart", () => {
    expect(clampAiWidth(100, 1600)).toBe(280);
    expect(clampAiWidth(500, 1600)).toBe(500);
    expect(clampAiWidth(1400, 1600)).toBe(1040);
  });
});

describe("answers cut at the length limit", () => {
  it("are marked for every provider", () => {
    const chat = { finish_reason: "length", message: { content: null, reasoning_content: "…" } };
    expect(chatTurn({ model: "m", choices: [chat] }).stopReason).toBe("max_tokens");
    const incomplete_details = { reason: "max_output_tokens" };
    expect(responsesTurn({ model: "m", output: [], incomplete_details }).stopReason).toBe(
      "max_tokens",
    );
    expect(geminiTurn({ candidates: [{ finishReason: "MAX_TOKENS" }] }, "m").stopReason).toBe(
      "max_tokens",
    );
  });
});
