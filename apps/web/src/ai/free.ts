// The free AI tier: no key, the same model and allowance as the TradeGlot assistant in the phone app
// and the Trader role, behind the Studio's own `/api/ai/free` (preview Worker,
// deploy/preview/free-ai.mjs). The request is Chat Completions shaped, so it reuses the DeepSeek
// message mapping. When the allowance runs out the drawer says so and the user can switch to their own key.
import { getLang } from "../i18n";
import { chatMessages, chatTurn, type ChatOutput } from "./openai";
import { AiError, type AiProvider, type Msg } from "./provider";
import type { ToolDef } from "./tools";

/** Shown until the server names the model that answered. */
export const FREE_MODEL = "TradeGlot";
export const FREE_URL = "/api/ai/free";

/** One rolling window of the account's allowance, in tokens. */
export interface FreeWindow {
  used: number;
  limit: number | null;
  left: number | null;
  resetsAt: string | null;
}

/**
 * What is left, as the server counts it: requests today for a visitor without an account, or
 * (`unit: "tokens"`) the account's AI allowance shared with the TradeGlot assistant.
 */
export interface FreeQuota {
  unit?: "tokens";
  /** null: no limit. */
  left: number | null;
  limit: number | null;
  /** ISO time the count starts over, or the first tokens free up; null when nothing is used. */
  resetsAt: string | null;
  /** False when the daily allowance all visitors share is used up. */
  siteOpen: boolean;
  /** The account's 5-hour and 7-day windows; absent for a visitor. */
  session?: FreeWindow;
  week?: FreeWindow;
}

type FreeAnswer = ChatOutput & { error?: { message?: string }; quota?: unknown };

type Listener = (q: FreeQuota) => void;
const listeners = new Set<Listener>();

/** Calls `fn` whenever the server reports the quota; returns the unsubscribe function. */
export function onFreeQuota(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function report(q: unknown): void {
  if (q && typeof q === "object" && "left" in q) for (const fn of listeners) fn(q as FreeQuota);
}

/** Asks the server what is left today (shown when the free tier is picked). */
export async function loadFreeQuota(): Promise<void> {
  try {
    const r = await fetch(`${FREE_URL}/quota`);
    if (r.ok) report(((await r.json()) as { quota?: unknown }).quota);
  } catch {
    // offline or no server: the count appears with the first answer
  }
}

export class FreeProvider implements AiProvider {
  readonly label = "TradeGlot free";
  readonly model = FREE_MODEL;

  async send(system: string, messages: Msg[], tools: ToolDef[], signal: AbortSignal) {
    let res: Response;
    try {
      res = await fetch(FREE_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal,
        body: JSON.stringify({
          locale: getLang(),
          messages: chatMessages(system, messages),
          tools: tools.map((t) => ({
            type: "function",
            function: { name: t.name, description: t.description, parameters: t.input_schema },
          })),
        }),
      });
    } catch (e) {
      if (signal.aborted) throw new AiError("aborted", "stopped");
      throw new AiError("network", e instanceof Error ? e.message : String(e));
    }
    const text = await res.text();
    let body: FreeAnswer | null = null;
    try {
      body = JSON.parse(text) as FreeAnswer;
    } catch {
      // not JSON: handled below
    }
    report(body?.quota);
    if (!res.ok || !body?.choices) {
      const message = body?.error?.message ?? (text.slice(0, 300) || `HTTP ${res.status}`);
      throw new AiError(res.status === 429 ? "rate" : "api", message);
    }
    return chatTurn(body);
  }
}
