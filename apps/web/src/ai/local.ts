// AI that runs on the user's own computer or server: any OpenAI-compatible Chat
// Completions endpoint, such as Ollama, LM Studio, vLLM or a llama.cpp server. Requests go
// straight from the browser to that address and never through the Studio relay or TradeGlot.
// A key is optional; most local servers need none.
import { requestJson } from "./http";
import { chatMessages, chatTurn, type ChatOutput } from "./openai";
import type { AiProvider, Msg } from "./provider";
import type { ToolDef } from "./tools";

export const LOCAL_URL = "http://localhost:11434/v1";

/** Default addresses of common local servers, offered as suggestions. */
export const LOCAL_PRESETS: { label: string; url: string }[] = [
  { label: "Ollama", url: "http://localhost:11434/v1" },
  { label: "LM Studio", url: "http://localhost:1234/v1" },
  { label: "llama.cpp server or vLLM", url: "http://localhost:8080/v1" },
];

/** The base address without a trailing slash, or null when it is not a plain http(s) URL. */
export function normalizeBase(input: string): string | null {
  const s = input.trim().replace(/\/+$/, "");
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password || u.search || u.hash) return null;
    return s;
  } catch {
    return null;
  }
}

const auth = (key: string): Record<string, string> =>
  key ? { authorization: `Bearer ${key}` } : {};

/** The request body; tools are left out when there are none (some servers reject `tools: []`). */
export function localBody(model: string, system: string, messages: Msg[], tools: ToolDef[]) {
  return {
    model,
    stream: false,
    messages: chatMessages(system, messages),
    ...(tools.length
      ? {
          tools: tools.map((t) => ({
            type: "function",
            function: { name: t.name, description: t.description, parameters: t.input_schema },
          })),
        }
      : {}),
  };
}

export class LocalProvider implements AiProvider {
  readonly label: string;

  constructor(
    private readonly base: string,
    private readonly apiKey: string,
    readonly model: string,
  ) {
    this.label = `Local AI (${new URL(base).host})`;
  }

  async send(system: string, messages: Msg[], tools: ToolDef[], signal: AbortSignal) {
    const r = await requestJson<ChatOutput>({
      provider: "local",
      base: this.base,
      path: "/chat/completions",
      headers: auth(this.apiKey),
      signal,
      body: localBody(this.model, system, messages, tools),
    });
    return chatTurn(r);
  }
}

/** Model ids the local server lists at `/models` (Ollama, LM Studio, vLLM and llama.cpp do). */
export async function listLocalModels(base: string, key: string): Promise<string[]> {
  const r = await requestJson<{ data?: { id: string }[] }>({
    provider: "local",
    base,
    path: "/models",
    headers: auth(key),
  });
  return (r.data ?? []).map((m) => m.id);
}
