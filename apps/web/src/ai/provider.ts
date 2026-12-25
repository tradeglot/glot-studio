// Model providers for the AI panel. Bring-your-own key goes only to the chosen provider
// (design §4.6.4). The hosted TradeGlot provider is not available yet. `?ai=mock` uses a
// scripted provider for tests.
import { CHECK_MARKER } from "../check/prompt";
import { ANSWER_ONLY, type ToolDef } from "./tools";

export type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean }
  | { type: string; [k: string]: unknown };

export interface Msg {
  role: "user" | "assistant";
  content: Block[];
}

export interface Turn {
  content: Block[];
  /** "tool_use", "end_turn", "refusal", or "max_tokens" when the answer was cut at its limit. */
  stopReason: string | null;
  /** The model that served the answer (may be a server-side fallback). */
  model: string;
}

export interface AiProvider {
  readonly label: string;
  readonly model: string;
  send(system: string, messages: Msg[], tools: ToolDef[], signal: AbortSignal): Promise<Turn>;
}

export const ANTHROPIC_MODEL = "claude-opus-5-5";

const PORTABLE = new Set(["text", "tool_use", "tool_result"]);

/** Messages with only the blocks every provider reads (no thinking, reasoning or raw parts). */
export function portable(messages: Msg[]): Msg[] {
  return messages
    .map((m) => ({
      role: m.role,
      content: m.content
        .filter((b) => PORTABLE.has(b.type))
        .map((b) => {
          const rest = { ...b } as Record<string, unknown>;
          delete rest.gemini;
          return rest as Block;
        }),
    }))
    .filter((m) => m.content.length > 0);
}

/** Anthropic Messages API, called from the browser with the user's own key. */
export class AnthropicProvider implements AiProvider {
  readonly label = "Anthropic";

  constructor(
    private readonly apiKey: string,
    readonly model: string = ANTHROPIC_MODEL,
  ) {}

  async send(system: string, messages: Msg[], tools: ToolDef[], signal: AbortSignal) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: this.apiKey, dangerouslyAllowBrowser: true });
    try {
      const stream = client.beta.messages.stream(
        {
          model: this.model,
          max_tokens: 16000,
          thinking: { type: "adaptive" },
          // Retry on a substitute model when the requested one declines (server-side).
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system,
          tools: tools as never,
          messages: messages as never,
        },
        { signal },
      );
      const m = await stream.finalMessage();
      return { content: m.content as Block[], stopReason: m.stop_reason, model: m.model };
    } catch (e) {
      throw explain(e, Anthropic);
    }
  }
}

function explain(e: unknown, A: typeof import("@anthropic-ai/sdk").default): Error {
  if (e instanceof A.AuthenticationError) return new AiError("key", e.message);
  if (e instanceof A.PermissionDeniedError) return new AiError("key", e.message);
  if (e instanceof A.RateLimitError) return new AiError("rate", e.message);
  if (e instanceof A.APIUserAbortError) return new AiError("aborted", e.message);
  if (e instanceof A.APIConnectionError) return new AiError("network", e.message);
  if (e instanceof A.APIError) return new AiError("api", e.message);
  return e instanceof Error ? e : new Error(String(e));
}

export type AiErrorKind = "key" | "rate" | "network" | "api" | "aborted";

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "AiError";
  }
}

/**
 * Scripted provider for end-to-end tests: reads the active file, proposes one edit, answers.
 * An answer-only request reads the file and answers in words.
 */
export class MockProvider implements AiProvider {
  readonly label = "Mock";
  readonly model = "mock-assistant";

  constructor(private readonly activePath: () => string | null) {}

  async send(_system: string, messages: Msg[]): Promise<Turn> {
    const lastUser = findLastIndex(messages, (m) => m.content.some((b) => b.type === "text"));
    const step = messages.slice(lastUser + 1).filter((m) => m.role === "assistant").length;
    const path = this.activePath();
    const turn = (content: Block[], stopReason = "tool_use"): Turn => ({
      content,
      stopReason,
      model: this.model,
    });
    const ask = messages[lastUser]?.content.find((b) => b.type === "text") as { text?: string };
    const check = ask?.text?.includes(CHECK_MARKER) ? /`(strategies\/[^`]+)`/.exec(ask.text) : null;
    if (check) return mockCheck(step, check[1]!, turn);
    if (ask?.text?.includes(ANSWER_ONLY) && step > 0 && path)
      return turn(
        [{ type: "text", text: `${path} is a Glot program. This is a scripted explanation.` }],
        "end_turn",
      );
    if (step === 0 && path) {
      return turn([{ type: "tool_use", id: "mock_1", name: "read_file", input: { path } }]);
    }
    if (step === 1 && path) {
      const last = messages.at(-1)!.content[0] as { content: string };
      const source = (JSON.parse(last.content) as { content: string }).content;
      const first = source.split("\n")[0]!;
      return turn([
        {
          type: "tool_use",
          id: "mock_2",
          name: "apply_edit",
          input: {
            path,
            summary: "Add a header comment",
            edits: [{ old: first, new: `${first}\n// Reviewed with the AI assistant` }],
          },
        },
      ]);
    }
    return turn(
      [{ type: "text", text: "I proposed one change: a header comment. Review the diff below." }],
      "end_turn",
    );
  }
}

/** The strategy check's scripted answer: one EMA-cross strategy as a whole-file proposal. */
function mockCheck(step: number, path: string, turn: (c: Block[], s?: string) => Turn): Turn {
  if (step > 0)
    return turn(
      [
        {
          type: "text",
          text: "Buys when EMA 12 crosses over EMA 26 and closes on the cross back, with an ATR stop. Review the diff.",
        },
      ],
      "end_turn",
    );
  const content = `glot 0.3

// Strategy check draft: EMA 12/26 cross with an ATR stop.
strategy "EMA cross check" (overlay = true, fill = pine, account = netting)

input fast = 12
input slow = 26
input stopAtr = 2

let f = ta.ema(close, fast)
let s = ta.ema(close, slow)
let atr = ta.atr(14)

if f crosses_over s and position.size == 0 {
    trade.buy(size = risk_pct(1%), sl = dist.price(atr * stopAtr), id = "L", reason = "ema_cross_up")
}
if f crosses_under s and position.side == buy {
    trade.close("L", reason = "ema_cross_down")
}
`;
  return turn([
    {
      type: "tool_use",
      id: "mock_check",
      name: "write_file",
      input: { path, summary: "EMA cross strategy from the idea", content },
    },
  ]);
}

function findLastIndex<T>(xs: T[], f: (x: T) => boolean): number {
  for (let i = xs.length - 1; i >= 0; i--) if (f(xs[i]!)) return i;
  return -1;
}
