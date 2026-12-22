// JSON over HTTPS for the bring-your-own-key providers. Requests go straight from the browser to
// the provider. When the browser blocks a provider that sends no CORS headers, the request is
// retried once through the Studio's pass-through relay (`/api/ai/<provider>/...`, preview
// Worker), which forwards to that provider's fixed address and stores nothing.
import { AiError } from "./provider";

export interface JsonRequest {
  /** Provider id, for the relay path. */
  provider: string;
  /** Provider base URL, for example https://api.openai.com/v1. */
  base: string;
  path: string;
  headers: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  /** Allow the relay fallback (providers whose CORS support is not certain). */
  relay?: boolean;
}

export function relayUrl(provider: string, path: string): string {
  return `/api/ai/${provider}${path}`;
}

export async function requestJson<T>(r: JsonRequest): Promise<T> {
  const init: RequestInit = {
    method: r.body === undefined ? "GET" : "POST",
    headers: {
      ...r.headers,
      ...(r.body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: r.body === undefined ? undefined : JSON.stringify(r.body),
    signal: r.signal,
  };
  let res: Response;
  try {
    res = await fetch(r.base + r.path, init);
  } catch (e) {
    if (r.signal?.aborted) throw new AiError("aborted", "stopped");
    if (!r.relay) throw new AiError("network", e instanceof Error ? e.message : String(e));
    try {
      res = await fetch(relayUrl(r.provider, r.path), init);
    } catch (e2) {
      if (r.signal?.aborted) throw new AiError("aborted", "stopped");
      throw new AiError("network", e2 instanceof Error ? e2.message : String(e2));
    }
  }
  const text = await res.text();
  if (!res.ok) throw new AiError(kindOf(res.status), errorMessage(text) || `HTTP ${res.status}`);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AiError("api", "the provider sent an answer that is not JSON");
  }
}

function kindOf(status: number): "key" | "rate" | "api" {
  if (status === 401 || status === 403) return "key";
  if (status === 429) return "rate";
  return "api";
}

/** The `error.message` of a provider error body (OpenAI, Gemini and DeepSeek use this shape). */
function errorMessage(text: string): string {
  try {
    const j = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    if (typeof j.error === "string") return j.error;
    return j.error?.message ?? j.message ?? "";
  } catch {
    return text.slice(0, 300);
  }
}

/** Tool input sent by the model as a JSON string; malformed or truncated input becomes {}. */
export function parseArgs(s: unknown): Record<string, unknown> {
  if (s && typeof s === "object") return s as Record<string, unknown>;
  try {
    const v = JSON.parse(String(s ?? "{}")) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
