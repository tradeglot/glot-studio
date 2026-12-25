// Google Gemini (generateContent) with the user's own key; the Gemini API answers browsers
// directly (CORS). Model parts are kept as sent so thought signatures go back unchanged.
import { parseArgs, requestJson } from "./http";
import type { AiProvider, Block, Msg, Turn } from "./provider";
import type { ToolDef } from "./tools";

type Part = Record<string, unknown> & {
  text?: string;
  thought?: boolean;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
};

/** Gemini `contents` from the loop's messages; tool results answer by function name. */
export function geminiContents(messages: Msg[]): unknown[] {
  const names = new Map<string, string>();
  const out: unknown[] = [];
  for (const m of messages) {
    const parts: unknown[] = [];
    for (const b of m.content) {
      const raw = (b as { gemini?: Part }).gemini;
      if (m.role === "assistant" && raw) {
        parts.push(raw);
        if (b.type === "tool_use")
          names.set((b as { id: string }).id, (b as { name: string }).name);
      } else if (b.type === "text") parts.push({ text: (b as { text: string }).text });
      else if (b.type === "tool_use") {
        const u = b as { id: string; name: string; input: Record<string, unknown> };
        names.set(u.id, u.name);
        parts.push({ functionCall: { id: u.id, name: u.name, args: u.input } });
      } else if (b.type === "tool_result") {
        const r = b as { tool_use_id: string; content: string; is_error?: boolean };
        let response: unknown;
        try {
          response = JSON.parse(r.content) as unknown;
        } catch {
          response = r.content;
        }
        if (!response || typeof response !== "object" || Array.isArray(response))
          response = r.is_error ? { error: response } : { result: response };
        parts.push({
          functionResponse: { id: r.tool_use_id, name: names.get(r.tool_use_id) ?? "", response },
        });
      }
    }
    if (parts.length) out.push({ role: m.role === "assistant" ? "model" : "user", parts });
  }
  return out;
}

interface GeminiOutput {
  modelVersion?: string;
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: Part[] } }[];
}

export function geminiTurn(r: GeminiOutput, model: string): Turn {
  const c = r.candidates?.[0];
  const content: Block[] = [];
  let n = 0;
  for (const p of c?.content?.parts ?? []) {
    if (p.functionCall) {
      const id = p.functionCall.id ?? `call_${Date.now()}_${n++}`;
      const input = parseArgs(p.functionCall.args);
      content.push({ type: "tool_use", id, name: p.functionCall.name, input, gemini: p });
    } else if (typeof p.text === "string" && !p.thought) {
      content.push({ type: "text", text: p.text, gemini: p });
    } else content.push({ type: "gemini_part", gemini: p });
  }
  const blocked =
    !!r.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCK/.test(c?.finishReason ?? "");
  const tool = content.some((b) => b.type === "tool_use");
  return {
    content,
    stopReason: blocked
      ? "refusal"
      : c?.finishReason === "MAX_TOKENS"
        ? "max_tokens"
        : tool
          ? "tool_use"
          : "end_turn",
    model: r.modelVersion ?? model,
  };
}

export class GeminiProvider implements AiProvider {
  readonly label = "Gemini";
  constructor(
    private readonly apiKey: string,
    readonly model: string,
  ) {}

  async send(system: string, messages: Msg[], tools: ToolDef[], signal: AbortSignal) {
    const r = await requestJson<GeminiOutput>({
      provider: "gemini",
      base: "https://generativelanguage.googleapis.com/v1beta",
      path: `/models/${encodeURIComponent(this.model)}:generateContent`,
      headers: { "x-goog-api-key": this.apiKey },
      signal,
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: geminiContents(messages),
        tools: [
          {
            functionDeclarations: tools.map((t) => ({
              name: t.name,
              description: t.description,
              parametersJsonSchema: t.input_schema,
            })),
          },
        ],
      },
    });
    return geminiTurn(r, this.model);
  }
}
