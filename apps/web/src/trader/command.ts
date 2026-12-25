// Command reader shared by the command box (C04) and the assistant chat (C11), ported from the
// phone app's assistant: a short trading command, typed or spoken in English or Vietnamese,
// becomes one structured command. Signed in, TradeGlot's reader (hub `assistant_parse`) reads it
// first; when it fails, is unsure or takes longer than 1.5 s, the reader here answers. A command
// only fills a paper ticket or a draft card: nothing here places an order.
import type { Timeframe } from "@glot-studio/data-feed";
import type { OrderType, Side } from "@glot-studio/paper";
import { expand, symbolIn, unknownIn, type Word } from "./lexicon";

export interface OrderCommand {
  kind: "order";
  symbol: string | null;
  side: Side;
  lots: number;
  type: OrderType;
  /** Entry price of a limit or stop order. */
  price: number | null;
  sl: number | null;
  tp: number | null;
  /** Stop and target as a distance from the entry ("sl 20 giá"). */
  slDist: number | null;
  tpDist: number | null;
}

export type Command =
  | OrderCommand
  /** The price now; `tf` when the question named a timeframe. */
  | { kind: "price"; symbol: string | null; tf: Timeframe | null }
  /** Watch in the background and announce entries ("canh vàng, có điểm thì báo"). */
  | { kind: "watch"; symbol: string | null; tf: Timeframe | null }
  /** A question to think about (analysis, advice, why): chat mode answers it; else `fallback`. */
  | { kind: "talk"; symbol: string | null; fallback: Command | null }
  /** A chart in the chat at `tf` (null: the chart's own timeframe). */
  | { kind: "chart"; symbol: string | null; tf: Timeframe | null }
  /** Close all (symbol null) or one symbol's positions; `fraction` 0.5 closes half. */
  | { kind: "close"; symbol: string | null; fraction: 1 | 0.5 }
  | { kind: "cancelAll" }
  | { kind: "signals"; symbol: string | null };

export interface Reading {
  command: Command | null;
  /** A word to ask the person about, when the command needs it. */
  unknown: string | null;
  via: "hub" | "local";
}

export const DEFAULT_LOTS = 0.01;
/** Commands answered from the local reading without asking the hub. */
const LOCAL_KINDS = new Set<Command["kind"]>(["chart", "price", "signals", "talk", "watch"]);
export const REMOTE_TIMEOUT_MS = 1500;

/**
 * A number as people type it: "4080", "4,080.50", "0,01" (decimal comma). A comma followed by
 * exactly three digits is a thousands separator; any other comma is a decimal point.
 */
export function parseNumber(s: string): number | null {
  let x = s.trim();
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(x)) x = x.replace(/,/g, "");
  else x = x.replace(",", ".");
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(x)) return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

const NUM = String.raw`(\d[\d.,]*)`;
/** Words after a number that make it a distance, not a price. */
const UNIT = String.raw`(?:\s+(gia|points?|pts|pips?|dollars?|usd))?`;
const BUY = /\b(buy|long|mua)\b/;
const SELL = /\b(sell|short)\b/;

/** A stop or target in the text: a price, or a distance when a unit word follows. */
function level(t: string, words: string): { at: number | null; dist: number | null } {
  const m = new RegExp(String.raw`\b(?:${words})\s+(?:at\s+)?${NUM}${UNIT}`).exec(t);
  const n = m ? parseNumber(m[1]!) : null;
  if (n === null) return { at: null, dist: null };
  return m![2] ? { at: null, dist: n } : { at: n, dist: null };
}

function sideOf(t: string): Side | null {
  if (BUY.test(t)) return "BUY";
  if (SELL.test(t) || /\bban\b/.test(t)) return "SELL";
  return null;
}

function orderOf(t: string, side: Side, symbol: string | null): OrderCommand {
  const sideWord = String.raw`(?:buy|sell|long|short|mua|ban)`;
  const lotsM =
    new RegExp(String.raw`\b${NUM}\s*(?:lots?|lo)\b`).exec(t) ??
    new RegExp(String.raw`\b${sideWord}\s+${NUM}(?!\s*(?:gia|points?|pts))`).exec(t);
  const lots = lotsM ? parseNumber(lotsM[1]!) : null;
  const limit = new RegExp(String.raw`\b(?:limit|gioi han)\s+(?:at\s+)?${NUM}`).exec(t);
  // "buy stop 4120" (stop right after the side) is a stop order; any other "stop N" is a stop loss.
  const stopEntry = new RegExp(
    String.raw`\b${sideWord}\s+stop\s+(?:order\s+)?${NUM}|\bstop (?:order|entry)\s+${NUM}`,
  ).exec(t);
  const rest = stopEntry ? t.replace(stopEntry[0], " ") : t;
  const sl = level(rest, "sl|stop loss|stop");
  const tp = level(rest, "tp|take profit|target");
  const type: OrderType = limit ? "limit" : stopEntry ? "stop" : "market";
  const priceText = limit?.[1] ?? stopEntry?.[1] ?? stopEntry?.[2];
  return {
    kind: "order",
    symbol,
    side,
    lots: lots && lots > 0 ? lots : DEFAULT_LOTS,
    type,
    price: priceText ? parseNumber(priceText) : null,
    sl: sl.at,
    tp: tp.at,
    slDist: sl.dist,
    tpDist: tp.dist,
  };
}

/**
 * The timeframe a normalized text names, or null: "1 phut", "1p", "m1", "nen 5", "4 tieng", "h4",
 * "daily". Minutes round down to the nearest timeframe the feeds give (3 minutes reads as M1).
 */
export function tfIn(t: string): Timeframe | null {
  const tf = /\b(m|h)(1|4|5|15|30)\b|\b(d1|daily|ngay|day)\b|\b(weekly|tuan)\b/.exec(t);
  if (tf?.[1] === "m") return minutes(Number(tf[2]));
  if (tf?.[1] === "h") return tf[2] === "4" ? "H4" : "H1";
  if (tf?.[3]) return "D1";
  const m = /\b(\d{1,3})\s*(p|ph|phut|m|min|mins|minutes?)\b/.exec(t);
  if (m) return minutes(Number(m[1]));
  const h = /\b(\d{1,2})\s*(h|gio|tieng|hours?)\b/.exec(t);
  if (h) return Number(h[1]) >= 4 ? "H4" : "H1";
  if (/\b(nen|khung|chart|bieu do) (\d{1,2})\b/.test(t))
    return minutes(Number(/\b(?:nen|khung|chart|bieu do) (\d{1,2})\b/.exec(t)![1]));
  return null;
}

function minutes(n: number): Timeframe {
  if (n < 5) return "M1";
  if (n < 15) return "M5";
  if (n < 30) return "M15";
  if (n < 60) return "M30";
  return n < 240 ? "H1" : "H4";
}

const CHART = /\b(chart|charts|bieu do|do thi|khung|candles?|nen (?=\d|m\d|h\d))\b/;
const PRICE =
  /\b(gia|price|quote|bao nhieu|how much|tang hay giam|len hay xuong|the nao roi|dang the nao|trend|xu huong)\b/;

const WATCH_VERB =
  /\b(canh(?! bao| tranh)|canh chung|theo doi|do tim|san diem|san lenh|tim diem|watch|monitor|keep an eye on|scan)\b/;
const WATCH_PHRASE =
  /\bco (?:diem|tin hieu|signals?|co hoi|setup)(?: vao)?(?: lenh)? thi bao\b|\bbao (?:toi |minh |anh |em )?khi co (?:diem|tin hieu|signals?|co hoi|setup)\b|\b(?:tell|notify) me (?:when|of|on) (?:there is |there s )?(?:an? )?(?:entry|setup|signal)\b/;

const WHEN_THEN =
  /\b(cham|toi|len|xuong|ve|vuot|thung|hits?|reach(?:es)?|touch(?:es)?|above|below)\b.*\b(thi|then|roi)\b.*\b(mua|ban|buy|sell|long|short|vao)\b/;
const TALK = new RegExp(
  String.raw`\b(` +
    [
      "phan tich",
      "nhan dinh",
      "nhan xet",
      "danh gia",
      "du doan",
      "du bao",
      "co nen",
      "nen (?:vao|mua|ban|lam gi|danh|cho|giu)",
      "vao (?:lenh )?o dau",
      "diem vao",
      "vung vao",
      "ke hoach",
      "chien luoc",
      "tai sao",
      "vi sao",
      "giai thich",
      "ly do",
      "y kien",
      "tu van",
      "goi y",
      "kich ban",
      "setup",
      "analy[sz]e",
      "analysis",
      "should i",
      "outlook",
      "forecast",
      "why",
      "explain",
      "plan",
      "entry point",
      "where (?:to|should i|can i) (?:buy|sell|enter)",
      "what do you think",
      "suggest",
      // what something is or how it works, news and summaries: the chat answers them
      "la gi",
      "la cai gi",
      "nghia la",
      "y nghia",
      "la sao",
      "the nao",
      "ra sao",
      "hoat dong",
      "gioi thieu",
      "ke ve",
      "tim hieu",
      "tin tuc",
      "tom tat",
      "bao cao",
      "what (?:is|are) (?!the (?:current |last )?price)",
      "how does",
      "how do",
      "tell me about",
      // a call on the direction, answered with analysis instead of only the price
      "tang hay giam",
      "giam hay tang",
      "len hay xuong",
      "xuong hay len",
      "(?:con|se|co|dang) (?:tang|giam|len|xuong)(?: (?:nua|tiep))? (?:khong|ko|k|chua)",
      "(?:con|se) (?:tang|giam|len|xuong)(?: (?:nua|tiep))?",
      "xu huong",
      "trend",
      "going (?:up|down)",
      "up or down",
      "bullish",
      "bearish",
      // the chat knows the account shown on screen
      "so du",
      "balance",
      "equity",
      "news",
      String.raw`summar[iy]\w*`,
      "report",
    ].join("|") +
    String.raw`)\b`,
);

/** Reads a command with the dictionary only; null when the text is not a command. */
export function parseCommand(
  text: string,
  words: readonly Word[],
  known: ReadonlySet<string> = new Set(),
): Command | null {
  const t = expand(words, text);
  if (!t) return null;
  const symbol = symbolIn(words, text, known);
  // Read with the look-alikes marked: "cảm ơn bạn" or "số dư" is not a buy or a sell.
  const side = sideOf(expand(words, text, true));
  if (WATCH_PHRASE.test(t) || (WATCH_VERB.test(t) && !/\d{3,}/.test(t)))
    return { kind: "watch", symbol, tf: tfIn(t) };
  // A question to think about, unless it is an order with numbers ("buy 0.01 gold, why not"); a
  // price watch with a next step ("at 4080 buy") is planned by the chat (`plan_price_watch`).
  if (WHEN_THEN.test(t) || (TALK.test(t) && !(side && /\d/.test(t))))
    return {
      kind: "talk",
      symbol,
      fallback: symbol || PRICE.test(t) ? { kind: "price", symbol, tf: tfIn(t) } : null,
    };
  if (/\bclose half\b|\bclose 50 ?%|\bdong 50 ?%/.test(t))
    return { kind: "close", symbol, fraction: 0.5 };
  if (/\bclose all\b/.test(t)) return { kind: "close", symbol: null, fraction: 1 };
  if (/\b(close|dong)\b/.test(t) && !side) return { kind: "close", symbol, fraction: 1 };
  if (/\b(cancel|huy)\b/.test(t)) return { kind: "cancelAll" };
  if (/\b(signal|signals|tin hieu|s ?prime)\b/.test(t)) return { kind: "signals", symbol };
  if (!side && CHART.test(t)) return { kind: "chart", symbol, tf: tfIn(t) };
  if (!side) return symbol || PRICE.test(t) ? { kind: "price", symbol, tf: tfIn(t) } : null;
  return orderOf(t, side, symbol);
}

/** The local reading: the command, plus a word to ask about when the command needs it. */
export function readLocal(
  text: string,
  words: readonly Word[],
  known: ReadonlySet<string> = new Set(),
): Reading {
  const command = parseCommand(text, words, known);
  const needsWord = !command || (command.kind === "order" && !command.symbol);
  const unknown = needsWord ? unknownIn(words, text, known) : null;
  return { command, unknown, via: "local" };
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;

/** The checked command of a hub tool result (`structuredContent` or JSON text), or null. */
function hubBody(result: unknown): Record<string, unknown> | null {
  const r = result as { isError?: boolean; structuredContent?: unknown; content?: unknown[] };
  if (!r || typeof r !== "object" || r.isError) return null;
  if (r.structuredContent && typeof r.structuredContent === "object")
    return r.structuredContent as Record<string, unknown>;
  for (const part of r.content ?? []) {
    const text = (part as { type?: string; text?: string })?.text;
    if (typeof text !== "string") continue;
    try {
      const j = JSON.parse(text) as unknown;
      if (j && typeof j === "object") return j as Record<string, unknown>;
    } catch {
      // not JSON: next part
    }
  }
  return null;
}

/** The hub's answer as a reading; null when it failed or is unsure (the local reader answers). */
export function fromHub(result: unknown): Reading | null {
  const j = hubBody(result);
  if (!j) return null;
  const symbol = typeof j.symbol === "string" && j.symbol ? j.symbol.toUpperCase() : null;
  const unknownWord = typeof j.unknown_word === "string" ? j.unknown_word : null;
  if (j.kind === "unknown")
    return unknownWord ? { command: null, unknown: unknownWord, via: "hub" } : null;
  if ((num(j.confidence) ?? 0) < 0.5) return null;
  const at = (k: string) => num(j[k]);
  let command: Command | null = null;
  if (j.kind === "order" && (j.side === "BUY" || j.side === "SELL")) {
    const type = j.type === "limit" || j.type === "stop" ? j.type : "market";
    command = {
      kind: "order",
      symbol,
      side: j.side,
      lots: at("lots") ?? DEFAULT_LOTS,
      type,
      price: type === "market" ? null : at("price"),
      sl: at("sl"),
      tp: at("tp"),
      slDist: at("sl_dist"),
      tpDist: at("tp_dist"),
    };
  } else if (j.kind === "price") command = { kind: "price", symbol, tf: null };
  else if (j.kind === "closeAll") command = { kind: "close", symbol: null, fraction: 1 };
  else if (j.kind === "cancelAll") command = { kind: "cancelAll" };
  else if (j.kind === "signals") command = { kind: "signals", symbol };
  return command ? { command, unknown: null, via: "hub" } : null;
}

export interface ReadOptions {
  words: readonly Word[];
  known?: ReadonlySet<string>;
  /** Signed in: calls the hub reader with the text; absent while signed out. */
  remote?: ((text: string) => Promise<unknown>) | null;
  timeoutMs?: number;
}

/** Reads a command: the hub first when signed in, the local reader when it fails or is slow. */
export async function readCommand(text: string, opts: ReadOptions): Promise<Reading> {
  const local = readLocal(text, opts.words, opts.known);
  // Charts, prices and signals are read here for sure (the hub drops the timeframe).
  if (!opts.remote || (local.command && LOCAL_KINDS.has(local.command.kind))) return local;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((ok) => {
    timer = setTimeout(() => ok(null), opts.timeoutMs ?? REMOTE_TIMEOUT_MS);
  });
  const answer = await Promise.race([opts.remote(text).catch(() => null), late]);
  clearTimeout(timer);
  const hub = answer === null ? null : fromHub(answer);
  if (!hub) return local;
  // The dictionary here knows the person's words too: it fills a symbol the hub left out.
  const c = hub.command;
  const localSymbol = local.command && "symbol" in local.command ? local.command.symbol : null;
  if (c && "symbol" in c && !c.symbol && localSymbol)
    return { ...hub, command: { ...c, symbol: localSymbol } };
  if (!c && local.command && !local.unknown) return local;
  return hub;
}

/** Stop and target given as distances turned into prices from the entry (or `ref`, the price now). */
export function withPrices(c: OrderCommand, ref: number | null, scale: number): OrderCommand {
  const base = c.type !== "market" && c.price !== null ? c.price : ref;
  if (base === null || (c.slDist === null && c.tpDist === null)) return c;
  const up = c.side === "BUY" ? 1 : -1;
  const at = (d: number) => Number((base + d).toFixed(Math.max(0, scale)));
  return {
    ...c,
    sl: c.sl ?? (c.slDist !== null ? at(-up * c.slDist) : null),
    tp: c.tp ?? (c.tpDist !== null ? at(up * c.tpDist) : null),
    slDist: null,
    tpDist: null,
  };
}
