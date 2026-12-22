// Chat mode of the Trader assistant (C11): a question that is not a plain command ("analyze gold",
// "should I buy?", "why is it falling?") goes to the hub's `assistant_chat` through the Studio's
// account bridge. A language model answers after reading TradeGlot tools in the hub (prices, a
// computed market summary, partner signals, the positions sent here). The answer is text plus
// cards: charts and order DRAFTS that the chat shows as draft cards, sent only by a hold. Files and
// links the person attached go with the message (`attachments`, read by the hub). Like Claude, the
// allowance has a rolling 5-hour window and a 7-day window, and each conversation (an id made here;
// "New conversation" starts another) counts its own tokens: the meter under the chat shows them.
import type { Timeframe } from "@glot-studio/data-feed";
import { reportOf, type AnswerReport } from "./answer-report";
import { DEFAULT_LOTS, type OrderCommand } from "./command";
import { priceWatchOf, type PriceWatchPlan } from "./price-watch";

export interface TalkContext {
  symbol: string | null;
  venue: string;
  positions: {
    symbol: string;
    side: "BUY" | "SELL";
    lots: number;
    entry: number;
    sl: number | null;
    tp: number | null;
  }[];
  balance: { equity: number; currency: string } | null;
  riskPct: number | null;
}

export interface UsageWindow {
  used: number;
  limit: number | null;
  left: number | null;
  /** When the oldest counted tokens leave the window (ms); absent when nothing is counted. */
  resetsAt?: number;
}

export interface Usage extends UsageWindow {
  /** Which window the top-level numbers repeat: the one closest to its limit. */
  binding?: "session" | "week" | null;
  session?: UsageWindow;
  week?: UsageWindow;
  conversation?: { id: string; used: number; calls: number } | null;
}

/** What goes with a message: a document's text, a https link or a small image data URL. */
export type Attachment =
  | { kind: "text"; name: string; text: string }
  | { kind: "link"; url: string }
  | { kind: "image"; name: string; data: string };

export type TalkCard =
  | { kind: "chart"; symbol: string; tf: Timeframe }
  | { kind: "order"; order: OrderCommand; riskPct: number | null; reason: string }
  | { kind: "report"; report: AnswerReport }
  | { kind: "priceWatch"; plan: PriceWatchPlan };

export type TalkAnswer =
  | { ok: true; text: string; cards: TalkCard[]; usage: Usage | null }
  | { ok: false; reason: "off" | "limited" | "failed" };

/** Live progress while a chat answer forms (`trader/hub-stream.ts`). */
export interface TalkProgress {
  stage: "reading" | "thinking" | "writing";
  /** The TradeGlot tools the model asked for (reading). */
  tools?: string[];
  /** The answer written so far (writing). */
  text?: string;
}

/** Calls one hub tool through the account bridge; rejects on HTTP errors. `onEvent`: live progress. */
export type HubCall = (
  tool: string,
  args: Record<string, unknown>,
  onEvent?: (e: TalkProgress) => void,
) => Promise<unknown>;

const TFS = new Set<Timeframe>(["M1", "M5", "M15", "M30", "H1", "H4", "D1"]);
const OFF_MS = 10 * 60_000;
const MORNING_KEY = "glot.trader.morning";
const MAX_HISTORY = 10;
const MAX_CHARS = 1500; // what the hub keeps of one message

const pos = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
const str = (v: unknown, n: number): string => (typeof v === "string" ? v.slice(0, n) : "");

/** The tool's structured answer (`structuredContent` or JSON text), or null. */
export function bodyOf(result: unknown): Record<string, unknown> | null {
  const r = result as { structuredContent?: unknown; content?: { text?: unknown }[] } | null;
  if (r?.structuredContent && typeof r.structuredContent === "object")
    return r.structuredContent as Record<string, unknown>;
  const text = r?.content?.[0]?.text;
  if (typeof text !== "string") return null;
  try {
    const j = JSON.parse(text) as unknown;
    return j && typeof j === "object" ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function windowOf(v: unknown): UsageWindow | null {
  const u = v as Record<string, unknown> | null;
  if (!u || typeof u !== "object" || typeof u.used !== "number") return null;
  return {
    used: u.used,
    limit: typeof u.limit === "number" ? u.limit : null,
    left: typeof u.left === "number" ? u.left : null,
    resetsAt: typeof u.resetsAt === "number" ? u.resetsAt : undefined,
  };
}

export function usageOf(v: unknown): Usage | null {
  const top = windowOf(v);
  if (!top) return null;
  const u = v as Record<string, unknown>;
  const out: Usage = { ...top };
  const session = windowOf(u.session);
  const week = windowOf(u.week);
  if (session) out.session = session;
  if (week) out.week = week;
  if (u.binding === "session" || u.binding === "week") out.binding = u.binding;
  const c = u.conversation as Record<string, unknown> | null | undefined;
  if (c && typeof c.id === "string" && typeof c.used === "number")
    out.conversation = { id: c.id, used: c.used, calls: typeof c.calls === "number" ? c.calls : 0 };
  return out;
}

const newId = (): string => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Cards of an answer, checked; an order card's lots are set later from the risk and the stop. */
export function cardsOf(list: unknown): TalkCard[] {
  const out: TalkCard[] = [];
  for (const raw of Array.isArray(list) ? list.slice(0, 4) : []) {
    const c = raw as Record<string, unknown>;
    const report = c?.kind === "report" ? reportOf(c) : null;
    if (report) {
      out.push({ kind: "report", report });
      continue;
    }
    const symbol = typeof c?.symbol === "string" ? c.symbol.toUpperCase().slice(0, 40) : "";
    if (!symbol) continue;
    if (c.kind === "price_watch") {
      const plan = priceWatchOf(c, symbol);
      if (plan) out.push({ kind: "priceWatch", plan });
    } else if (c.kind === "chart") {
      const tf = TFS.has(c.timeframe as Timeframe) ? (c.timeframe as Timeframe) : "M5";
      out.push({ kind: "chart", symbol, tf });
    } else if (c.kind === "order" && (c.side === "BUY" || c.side === "SELL") && pos(c.sl)) {
      const type = c.type === "limit" || c.type === "stop" ? c.type : "market";
      const order: OrderCommand = {
        kind: "order",
        symbol,
        side: c.side,
        lots: DEFAULT_LOTS,
        type,
        price: type === "market" ? null : pos(c.entry),
        sl: pos(c.sl),
        tp: pos(c.tp),
        slDist: null,
        tpDist: null,
      };
      out.push({ kind: "order", order, riskPct: pos(c.risk_pct), reason: str(c.reason, 300) });
    }
  }
  return out;
}

/** `{ model, seconds }` from a chat answer's `model` and `timing.total_ms`. */
export function lastOf(j: Record<string, unknown>): {
  model: string | null;
  seconds: number | null;
} {
  const timing = j.timing as { total_ms?: unknown } | undefined;
  const ms = typeof timing?.total_ms === "number" ? timing.total_ms : null;
  return {
    model: typeof j.model === "string" && j.model ? j.model.slice(0, 60) : null,
    seconds: ms === null ? null : Math.round(ms / 100) / 10,
  };
}

export class Talk {
  private history: { role: "user" | "assistant"; content: string }[] = [];
  private offUntil = 0;
  /** This conversation's id; the hub counts its tokens under it. */
  conversation = newId();
  usage: Usage | null = null;
  /** The model that wrote the last answer and how long the answer took, when the hub says. */
  last: { model: string | null; seconds: number | null } | null = null;

  private readonly listeners = new Set<() => void>();
  private readonly progress = new Set<(e: TalkProgress) => void>();

  constructor(private readonly hub: () => HubCall | null) {}

  /** Calls `fn` when chat may have turned on or off (sign-in finished); returns an unsubscribe. */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Calls `fn` with live progress while an answer forms; returns an unsubscribe. */
  onProgress(fn: (e: TalkProgress) => void): () => void {
    this.progress.add(fn);
    return () => this.progress.delete(fn);
  }

  /** True once a day after 5:00 local time, while chat is on: the chat opens with the morning report. */
  morningDue(
    store: Pick<Storage, "getItem" | "setItem"> = localStorage,
    now = new Date(),
  ): boolean {
    const day = now.toDateString();
    if (!this.available || now.getHours() < 5 || store.getItem(MORNING_KEY) === day) return false;
    store.setItem(MORNING_KEY, day);
    return true;
  }

  /** Tells the listeners; the wiring calls it once the account is known. */
  changed(): void {
    for (const fn of this.listeners) fn();
  }

  /** Signed in and the hub did not refuse the tool in the last 10 minutes. */
  get available(): boolean {
    return this.hub() !== null && Date.now() >= this.offUntil;
  }

  /** Forgets the messages and starts counting a new conversation. */
  newChat(): void {
    this.history = [];
    this.conversation = newId();
    if (this.usage)
      this.usage = { ...this.usage, conversation: { id: this.conversation, used: 0, calls: 0 } };
    this.changed();
  }

  /** Keeps a command and its answer in the conversation the model sees. */
  remember(role: "user" | "assistant", content: string): void {
    if (!content.trim()) return;
    this.history = [...this.history, { role, content: content.slice(0, MAX_CHARS) }].slice(
      -MAX_HISTORY,
    );
  }

  async ask(
    text: string,
    context: TalkContext,
    locale: string,
    attachments: Attachment[] = [],
    morning: string[] | null = null,
  ): Promise<TalkAnswer> {
    const hub = this.hub();
    if (!hub || !this.available) return { ok: false, reason: "off" };
    this.remember("user", text);
    const args = {
      messages: this.history,
      locale,
      conversation_id: this.conversation,
      ...(attachments.length ? { attachments } : {}),
      context: {
        symbol: context.symbol ?? undefined,
        venue: context.venue,
        positions: context.positions.slice(0, 20),
        balance: context.balance ?? undefined,
        risk_pct: context.riskPct ?? undefined,
        ...(morning ? { symbols: morning.slice(0, 8) } : {}),
      },
      // The morning report (hub morning.mjs): these symbols, positions and headlines in one card.
      ...(morning ? { morning: true } : {}),
    };
    let result: unknown;
    try {
      result = await hub("assistant_chat", args, (e) => {
        for (const fn of this.progress) fn(e);
      });
    } catch (e) {
      this.history = this.history.slice(0, -1);
      // 404: the hub does not list the tool yet; try again in 10 minutes.
      if ((e as { status?: number }).status === 404) this.offUntil = Date.now() + OFF_MS;
      return { ok: false, reason: (e as { status?: number }).status === 404 ? "off" : "failed" };
    }
    const j = bodyOf(result);
    const r = result as { isError?: boolean; content?: { text?: unknown }[] } | null;
    if (r?.isError && /^unknown tool/.test(String(r.content?.[0]?.text ?? ""))) {
      this.history = this.history.slice(0, -1);
      this.offUntil = Date.now() + OFF_MS;
      return { ok: false, reason: "off" };
    }
    if (j?.usage) this.usage = usageOf(j.usage) ?? this.usage;
    if (j && !r?.isError) this.last = lastOf(j);
    if (!j || r?.isError || typeof j.text !== "string") {
      this.history = this.history.slice(0, -1);
      return { ok: false, reason: j?.limited ? "limited" : "failed" };
    }
    // Above a report card the text is its first paragraph; the model keeps the whole answer.
    this.remember("assistant", typeof j.memory === "string" && j.memory.trim() ? j.memory : j.text);
    return { ok: true, text: j.text.trim(), cards: cardsOf(j.cards), usage: this.usage };
  }

  /** Reads the allowance windows and this conversation's tokens; keeps the last reading on failure. */
  async loadUsage(): Promise<Usage | null> {
    const hub = this.hub();
    if (!hub) return this.usage;
    try {
      const args = { conversation_id: this.conversation };
      this.usage = usageOf(bodyOf(await hub("assistant_usage", args))) ?? this.usage;
    } catch {
      // not listed yet or offline
    }
    return this.usage;
  }
}
