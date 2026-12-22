// TradingView alerts (partner-connection 0.1 §8): the answers of TradeGlot ID's
// `/account/alert-source` read into plain shapes, the message templates a person pastes into
// TradingView, and the words for what became of an alert. Pure: no DOM, no network. An alert is at
// most a draft on the paper account that the person approves; nothing here can place an order.

export interface AlertSource {
  createdAt: number;
  lastAt: number | null;
  passphrase: boolean;
}

export type AlertState = "received" | "note" | "drafted" | "refused";

export interface AlertEvent {
  id: string;
  at: number;
  text: string;
  state: AlertState;
  error: string | null;
}

export interface AlertData {
  source: AlertSource | null;
  events: AlertEvent[];
}

const STATES: readonly string[] = ["received", "note", "drafted", "refused"];
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** GET /account/alert-source, or null when the answer is not one (an older TradeGlot ID). */
export function parseAlertData(body: unknown): AlertData | null {
  const b = obj(body);
  if (!Array.isArray(b.events)) return null;
  const s = obj(b.source);
  const createdAt = num(s.createdAt);
  return {
    source:
      createdAt === null
        ? null
        : { createdAt, lastAt: num(s.lastAt), passphrase: s.passphrase === true },
    events: b.events.map(obj).flatMap((e) =>
      typeof e.id === "string" && STATES.includes(String(e.state))
        ? [
            {
              id: e.id,
              at: num(e.at) ?? 0,
              text: typeof e.text === "string" ? e.text : "",
              state: e.state as AlertState,
              error: typeof e.error === "string" ? e.error : null,
            },
          ]
        : [],
    ),
  };
}

/** Same rule as TradeGlot ID: empty, or 8 to 64 characters without quotes, backslashes or outer spaces. */
export const passphraseOk = (s: string): boolean =>
  s === "" || (s === s.trim() && s.length >= 8 && s.length <= 64 && !/["\\\p{Cc}]/u.test(s));

export type TemplateKind = "alert" | "strategy";

/**
 * The alert message to paste into TradingView. `alert` is for a price or indicator alert (one side,
 * written by the person); `strategy` takes the side from the strategy and makes no draft when it
 * only closes. Both size by risk with a stop in percent, so they fit any symbol.
 */
export function messageTemplate(kind: TemplateKind, passphrase = ""): string {
  const strategy = kind === "strategy";
  return JSON.stringify(
    {
      symbol: "{{ticker}}",
      side: strategy ? "{{strategy.order.action}}" : "buy",
      ...(strategy ? { position: "{{strategy.market_position}}" } : {}),
      risk_pct: 0.5,
      stop_pct: 1,
      target_pct: 2,
      reason: strategy ? "{{strategy.order.comment}}" : "My alert at {{close}}",
      ...(passphrase ? { passphrase } : {}),
    },
    null,
    2,
  );
}

/** Refusals with their own words (`acct.alert.err.*`); any other code is shown as it is. */
const ERRORS = [
  "invalid_json",
  "wrong_passphrase",
  "paper_only",
  "invalid_side",
  "unknown_symbol",
  "size_required",
  "invalid_lots",
  "stop_required",
  "stop_wrong_side",
  "target_wrong_side",
  "price_unavailable",
  "automation_stopped",
  "too_many_waiting",
  "RISK_ABOVE_LIMIT",
] as const;
export type AlertError = (typeof ERRORS)[number];

export const alertError = (code: string | null): AlertError | null =>
  ERRORS.find((e) => e === code) ?? null;
