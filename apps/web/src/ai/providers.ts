// The providers the AI drawer offers: the free tier with no key (`free.ts`, small shared daily
// allowance), then the bring-your-own-key providers: one key per provider (encrypted in this
// browser, `keystore.ts`), a model the user picks from the provider's own model list or types,
// and the provider class that speaks its API. Last, AI on the user's own computer or server
// (`local.ts`): any OpenAI-compatible address, key optional, never relayed.
import { FREE_MODEL, FreeProvider } from "./free";
import { GeminiProvider } from "./gemini";
import { requestJson } from "./http";
import { LOCAL_URL, LocalProvider, listLocalModels } from "./local";
import { DeepSeekProvider, OpenAIProvider } from "./openai";
import { ANTHROPIC_MODEL, AnthropicProvider, type AiProvider } from "./provider";

export type ProviderId = "free" | "anthropic" | "openai" | "gemini" | "deepseek" | "local";

export interface ProviderSpec {
  id: ProviderId;
  label: string;
  keyHint: string;
  /** Where the user creates a key. */
  keyUrl: string;
  /** Used until the provider's model list arrives; the user can type any model id. */
  defaultModel: string;
  /** Preferred models in the provider's list, best first (patterns on the id). */
  prefer: RegExp[];
  create(key: string, model: string): AiProvider;
  listModels(key: string): Promise<string[]>;
  /** No key and one fixed model (the free tier). */
  noKey?: boolean;
  /** A server address the user chooses (AI on their own computer); the key is optional. */
  local?: boolean;
}

const openaiLike = (provider: ProviderId, base: string) => async (key: string) => {
  const r = await requestJson<{ data?: { id: string }[] }>({
    provider,
    base,
    path: "/models",
    headers: { authorization: `Bearer ${key}` },
    relay: true,
  });
  return (r.data ?? []).map((m) => m.id);
};

export const PROVIDERS: ProviderSpec[] = [
  {
    id: "free",
    label: "TradeGlot free (Qwen, limited)",
    keyHint: "",
    keyUrl: "",
    defaultModel: FREE_MODEL,
    prefer: [],
    noKey: true,
    create: () => new FreeProvider(),
    listModels: async () => [FREE_MODEL],
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    keyHint: "sk-ant-…",
    keyUrl: "https://console.anthropic.com/settings/keys",
    defaultModel: ANTHROPIC_MODEL,
    prefer: [/^claude-opus/, /^claude-sonnet/],
    create: (k, m) => new AnthropicProvider(k, m),
    listModels: async (key) => {
      const r = await requestJson<{ data?: { id: string }[] }>({
        provider: "anthropic",
        base: "https://api.anthropic.com/v1",
        path: "/models?limit=100",
        headers: {
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
      });
      return (r.data ?? []).map((m) => m.id);
    },
  },
  {
    id: "openai",
    label: "OpenAI GPT / Codex",
    keyHint: "sk-…",
    keyUrl: "https://platform.openai.com/api-keys",
    defaultModel: "gpt-6.2-sol",
    prefer: [/^gpt-\d+(\.\d+)?-sol$/, /^gpt-\d+(\.\d+)?-astra$/, /codex/, /^gpt-\d/],
    create: (k, m) => new OpenAIProvider(k, m),
    listModels: openaiLike("openai", "https://api.openai.com/v1"),
  },
  {
    id: "gemini",
    label: "Google Gemini",
    keyHint: "AIza…",
    keyUrl: "https://aistudio.google.com/app/apikey",
    defaultModel: "gemini-3.2-pro",
    prefer: [/^gemini-[\d.]+-pro$/, /^gemini-[\d.]+-flash$/, /^gemini-/],
    create: (k, m) => new GeminiProvider(k, m),
    listModels: async (key) => {
      const r = await requestJson<{
        models?: { name: string; supportedGenerationMethods?: string[] }[];
      }>({
        provider: "gemini",
        base: "https://generativelanguage.googleapis.com/v1beta",
        path: "/models?pageSize=200",
        headers: { "x-goog-api-key": key },
      });
      return (r.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent") ?? true)
        .map((m) => m.name.replace(/^models\//, ""));
    },
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    keyHint: "sk-…",
    keyUrl: "https://platform.deepseek.com/api_keys",
    defaultModel: "deepseek-v4-pro",
    prefer: [/pro/, /flash/, /^deepseek/],
    create: (k, m) => new DeepSeekProvider(k, m),
    listModels: openaiLike("deepseek", "https://api.deepseek.com"),
  },
  {
    id: "local",
    label: "AI on your computer (Ollama, LM Studio…)",
    keyHint: "",
    keyUrl: "",
    defaultModel: "qwen3",
    prefer: [/qwen/, /llama/, /gemma/],
    local: true,
    create: (k, m) => new LocalProvider(localUrl(), k, m),
    listModels: (k) => listLocalModels(localUrl(), k),
  },
];

/** The local server address the user chose, or Ollama's default. */
export function localUrl(): string {
  return loadChoice().localUrl ?? LOCAL_URL;
}

export function providerSpec(id: string): ProviderSpec {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]!;
}

/** Newest version first among ids that share a pattern: `gemini-3.10-pro` before `gemini-3.2-pro`. */
function byVersion(a: string, b: string): number {
  const v = (s: string) => (s.match(/\d+/g) ?? []).map(Number);
  const x = v(a);
  const y = v(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (y[i] ?? -1) - (x[i] ?? -1);
    if (d) return d;
  }
  return a.localeCompare(b);
}

/** The listed models in the order to offer them: preferred patterns first, newest first. */
export function rankModels(spec: ProviderSpec, ids: string[]): string[] {
  const rank = (id: string) => {
    const i = spec.prefer.findIndex((r) => r.test(id));
    return i < 0 ? spec.prefer.length : i;
  };
  return [...new Set(ids)].sort((a, b) => rank(a) - rank(b) || byVersion(a, b));
}

const CHOICE = "glot-studio.ai-choice";

export interface AiChoice {
  provider: ProviderId;
  /** Model per provider, as the user last picked it. */
  models: Partial<Record<ProviderId, string>>;
  /** Base address of the local OpenAI-compatible server. */
  localUrl?: string;
}

export function loadChoice(): AiChoice {
  try {
    const v = JSON.parse(localStorage.getItem(CHOICE) ?? "null") as AiChoice | null;
    if (v && PROVIDERS.some((p) => p.id === v.provider))
      return {
        provider: v.provider,
        models: v.models ?? {},
        ...(v.localUrl ? { localUrl: v.localUrl } : {}),
      };
  } catch {
    // fall through
  }
  return { provider: "free", models: {} };
}

export function saveChoice(c: AiChoice): void {
  try {
    localStorage.setItem(CHOICE, JSON.stringify(c));
  } catch {
    // storage unavailable: the choice lasts for this page only
  }
}
