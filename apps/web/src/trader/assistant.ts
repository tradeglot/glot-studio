// The trading assistant's answers (C11): reads a command with `command.ts` and answers with text,
// a draft card or a question about an unknown word. It only drafts: a card is sent when the person
// holds its button, and every draft passes the paper account's one gate. It never places an order.
import { unitsPerLot } from "@glot-studio/paper";
import { getLang, t } from "../i18n";
import { directMarkets, referenceMarkets } from "../run/live";
import type { Message } from "./chat-store";
import type { Timeframe } from "@glot-studio/data-feed";
import {
  DEFAULT_LOTS,
  readCommand,
  type Command,
  type OrderCommand,
  type Reading,
} from "./command";
import type { PriceWatchPlan } from "./price-watch";
import type { Lexicon } from "./lexicon";
import type { Attachment, Talk, TalkAnswer, TalkContext } from "./talk";
import { fmtPrice, lotsForRisk, paperSymbolOf } from "./paper-math";
import type { PaperSession } from "./paper-session";

export type Reply = Omit<Message, "id" | "at">;

/** Symbols offered when the assistant asks what a word means (after the chart's symbol). */
const COMMON = ["XAUUSD", "XAGUSD", "BTCUSDT", "ETHUSDT", "EURUSD"];

/** Paper symbols of every live market the Studio offers now. */
export function knownSymbols(): Set<string> {
  return new Set(
    [...referenceMarkets, ...directMarkets()].map((m) => paperSymbolOf(m.query, m.source)),
  );
}

export interface AssistantDeps {
  lexicon: Lexicon;
  session: PaperSession;
  /** Signed in: the hub reader; null while signed out (the local reader answers). */
  remote: () => ((text: string) => Promise<unknown>) | null;
  /** Chat mode (`talk.ts`); answers questions that are not commands when the hub offers it. */
  talk?: Talk;
}

const say = (text: string, extra: Partial<Reply> = {}): Reply => ({
  who: "assistant",
  text,
  ...extra,
});

/** Shown when a price or chart question names no symbol and nothing came before it. */
export const FALLBACK_SYMBOL = "XAUUSD";
/** Timeframe of a chart in the chat when the person names none. */
export const CHAT_TF: Timeframe = "M5";

export class Assistant {
  /** The symbol the conversation is about: the last one the person named. */
  private last: string | null = null;

  constructor(private readonly deps: AssistantDeps) {}

  /** Reads `text` the same way the command box does. */
  read(text: string): Promise<Reading> {
    return readCommand(text, {
      words: this.deps.lexicon.all(),
      known: knownSymbols(),
      remote: this.deps.remote(),
    });
  }

  /** The assistant's replies to what the person typed or said; files and links always go to chat mode. */
  async answer(text: string, attachments: Attachment[] = []): Promise<Reply[]> {
    const talk = this.deps.talk;
    if (attachments.length) {
      if (!talk?.available) return [say(t("assistant.attach.needChat"))];
      return (await this.talk(text, talk, attachments)) ?? [say(t("assistant.talk.failed"))];
    }
    const r = await this.read(text);
    // The chat also takes a word the dictionary does not know ("ét là gì"), instead of asking it.
    const unknownSymbol =
      Boolean(r.unknown) && (!r.command || !("symbol" in r.command) || !r.command.symbol);
    if (talk?.available && (r.command?.kind === "talk" || !r.command || unknownSymbol)) {
      const replies = await this.talk(text, talk);
      if (replies) return replies; // null: chat mode is off or failed, so read it as before
      // Still available: the answer failed. Say so instead of claiming the words were unclear.
      if (talk.available) return [say(t("assistant.talk.failed"))];
    }
    talk?.remember("user", text);
    if (r.command?.kind === "talk") {
      const fallback = r.command.fallback;
      return [fallback ? await this.run(fallback) : say(t("assistant.reply.unclear", { text }))];
    }
    if (r.unknown && (!r.command || !("symbol" in r.command) || !r.command.symbol))
      return [this.ask(r.unknown, text)];
    if (!r.command) return [say(t("assistant.reply.unclear", { text }))];
    const c = r.command;
    if ("symbol" in c && c.symbol) this.last = c.symbol;
    else if (c.kind === "order" && this.last) return [await this.run({ ...c, symbol: this.last })];
    return [await this.run(c)];
  }

  /** Saves the meaning the person picked, then answers the first command again. */
  async learn(word: string, symbol: string, text: string): Promise<Reply[]> {
    try {
      await this.deps.lexicon.add(word, "symbol", symbol);
    } catch {
      return [say(t("assistant.reply.saveFailed", { word }))];
    }
    const saved = say(t("assistant.reply.saved", { word, symbol }));
    return [saved, ...(await this.answer(text))];
  }

  /** "Show price" on the chips: the price of the symbol on the chart. */
  async priceOfChart(): Promise<Reply> {
    const symbol = this.deps.session.ticketSymbol;
    return symbol ? this.price(symbol) : say(t("assistant.reply.whichSymbol"));
  }

  /** The symbol a question is about: named, else the conversation's, the chart's, or gold. */
  private symbolFor(named: string | null): { symbol: string; guessed: boolean } {
    if (named) return { symbol: named, guessed: false };
    const known = this.last ?? this.deps.session.ticketSymbol;
    return known ? { symbol: known, guessed: false } : { symbol: FALLBACK_SYMBOL, guessed: true };
  }

  private chart(symbol: string, tf: Timeframe): Reply {
    if (!this.deps.session.valueOf(symbol)) return say(t("assistant.reply.noMarket", { symbol }));
    return say(t("assistant.reply.chart", { symbol, tf }), { chart: symbol, tf });
  }

  private ask(word: string, text: string): Reply {
    const first = this.deps.session.ticketSymbol;
    const symbols = [...new Set([...(first ? [first] : []), ...COMMON])].slice(0, 3);
    return say(t("assistant.reply.ask", { word }), { chips: { word, symbols, text } });
  }

  /** Chat mode: the answer's text, its first chart, then one draft card per suggested order. */
  /** The morning report: open positions' symbols, the chart's, then gold and bitcoin. */
  async morning(text: string): Promise<Reply[]> {
    const talk = this.deps.talk;
    if (!talk?.available) return [say(t("assistant.attach.needChat"))];
    const held = this.deps.session.account.state().positions.map((p) => p.symbol);
    const chart = this.deps.session.ticketSymbol;
    const symbols = [...new Set([...held, ...(chart ? [chart] : []), "XAUUSD", "BTCUSDT"])].slice(
      0,
      4,
    );
    return (await this.talk(text, talk, [], symbols)) ?? [say(t("assistant.talk.failed"))];
  }

  private async talk(
    text: string,
    talk: Talk,
    attachments: Attachment[] = [],
    morning: string[] | null = null,
  ): Promise<Reply[] | null> {
    const a: TalkAnswer = await talk.ask(
      text,
      this.context(),
      getLang() === "vi" ? "vi-VN" : "en-US",
      attachments,
      morning,
    );
    if (!a.ok && a.reason === "limited") {
      const u = talk.usage;
      const week = u?.binding === "week";
      const at = (week ? u?.week : u?.session)?.resetsAt ?? u?.resetsAt;
      const when = at ? whenText(at) : "—";
      return [say(t(week ? "assistant.talk.limitedWeek" : "assistant.talk.limited", { when }))];
    }
    if (!a.ok) return null;
    const out: Reply[] = [];
    const charts = a.cards.filter((c) => c.kind === "chart");
    const first = charts[0];
    const reports = a.cards.filter((c) => c.kind === "report");
    const report = reports[0];
    out.push(
      say(a.text || t("assistant.talk.empty"), {
        ...(first ? { chart: first.symbol, tf: first.tf } : {}),
        ...(report ? { report: report.report } : {}),
      }),
    );
    for (const c of a.cards) {
      if (c.kind === "report") {
        // A program comes with a second card that says what its code does.
        if (c !== report) out.push(say("", { report: c.report }));
        continue;
      }
      if (c.kind === "priceWatch") {
        this.last = c.plan.symbol;
        out.push(this.priceWatch(c.plan));
        continue;
      }
      if (c.kind === "chart") {
        if (c !== first)
          out.push(
            say(t("assistant.reply.chart", { symbol: c.symbol, tf: c.tf }), {
              chart: c.symbol,
              tf: c.tf,
            }),
          );
        this.last = c.symbol;
        continue;
      }
      const order = { ...c.order, lots: this.lotsFor(c.order, c.riskPct) };
      this.last = order.symbol;
      const reply = this.order(order);
      out.push(c.reason ? { ...reply, text: `${c.reason} ${reply.text}` } : reply);
    }
    return out;
  }

  /** What the model may know: the symbol talked about, the paper account and its rules. */
  private context(): TalkContext {
    const account = this.deps.session.account;
    const st = account.state();
    return {
      symbol: this.last ?? this.deps.session.ticketSymbol,
      venue: "paper",
      positions: st.positions.map((p) => ({
        symbol: p.symbol,
        side: p.side,
        lots: p.lots,
        entry: p.entry,
        sl: p.sl,
        tp: p.tp,
      })),
      balance: { equity: account.equity(), currency: "USD" },
      riskPct: account.rules.maxRiskPct,
    };
  }

  /** Lots that risk `riskPct` (else the rule's cap) between entry and stop, else the default. */
  /** A price watch card; lots from the risk at the trigger price and the stop. */
  private priceWatch(plan: PriceWatchPlan): Reply {
    const order = {
      kind: "order",
      symbol: plan.symbol,
      side: plan.side,
      lots: DEFAULT_LOTS,
      type: "limit",
      price: plan.price,
      sl: plan.sl,
      tp: plan.tp,
      slDist: null,
      tpDist: null,
    } as const;
    const lots = this.lotsFor(order, plan.riskPct);
    const price = fmtPrice(plan.price, this.deps.session.scale(plan.symbol));
    return say(
      t(plan.op === "below" ? "assistant.pwatch.offerBelow" : "assistant.pwatch.offerAbove", {
        symbol: plan.symbol,
        price,
      }),
      {
        card: { kind: "priceWatch", plan, lots },
      },
    );
  }

  private lotsFor(o: OrderCommand, riskPct: number | null): number {
    const account = this.deps.session.account;
    const entry = o.price ?? account.quote(o.symbol ?? "")?.last ?? null;
    const risk = Math.min(riskPct ?? account.rules.maxRiskPct, account.rules.maxRiskPct);
    const units = o.symbol ? unitsPerLot(o.symbol) : null;
    return lotsForRisk(risk, entry, o.sl, units, account.equity()) ?? o.lots;
  }

  private async run(c: Command): Promise<Reply> {
    const account = this.deps.session.account;
    switch (c.kind) {
      case "watch": {
        const { symbol } = this.symbolFor(c.symbol);
        this.last = symbol;
        const tf = c.tf ?? "M15";
        return say(t("assistant.watch.offer", { symbol, tf }), {
          card: { kind: "watch", symbol, tf },
        });
      }
      case "talk":
        return c.fallback ? this.run(c.fallback) : say(t("assistant.reply.unclear", { text: "" }));
      case "order":
        return this.order(c);
      case "price":
      case "chart": {
        const { symbol, guessed } = this.symbolFor(c.symbol);
        const reply =
          c.kind === "price"
            ? await this.price(symbol, c.tf ?? CHAT_TF)
            : this.chart(symbol, c.tf ?? CHAT_TF);
        return guessed
          ? { ...reply, text: `${reply.text} ${t("assistant.reply.guessed")}` }
          : reply;
      }
      case "signals":
        return say(t("assistant.reply.signals"));
      case "cancelAll": {
        const n = account.state().pending.length;
        if (!n) return say(t("assistant.reply.noPending"));
        return say(t("assistant.reply.cancel", { n }), { card: { kind: "cancel" } });
      }
      case "close": {
        const open = account
          .state()
          .positions.filter((p) => c.symbol === null || p.symbol === c.symbol);
        if (!open.length)
          return say(
            t(c.symbol ? "assistant.reply.noneOpenIn" : "assistant.reply.noneOpen", {
              symbol: c.symbol ?? "",
            }),
          );
        return say(t("assistant.reply.close", { n: open.length }), {
          card: { kind: "close", symbol: c.symbol, fraction: c.fraction },
        });
      }
    }
  }

  private order(c: OrderCommand): Reply {
    if (!c.symbol) return say(t("assistant.reply.whichSymbolOrder"));
    if (unitsPerLot(c.symbol) === null)
      return say(t("assistant.reply.viewOnly", { symbol: c.symbol }));
    if (!this.deps.session.price(c.symbol))
      return say(t("assistant.reply.noMarket", { symbol: c.symbol }));
    return say(t("assistant.reply.drafted"), { card: { kind: "order", order: c } });
  }

  private async price(symbol: string, tf: Timeframe = CHAT_TF): Promise<Reply> {
    const last = await this.deps.session.whenQuoted(symbol);
    if (last === null) return say(t("assistant.reply.noMarket", { symbol }));
    const price = fmtPrice(last, this.deps.session.scale(symbol));
    return say(t("assistant.reply.price", { symbol, price }), { chart: symbol, tf });
  }
}

/** "14:00" today, else "Mon 14:00", in local time: when an allowance window frees up. */
export function whenText(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const hm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return hm;
  return `${d.toLocaleDateString(getLang() === "vi" ? "vi-VN" : "en-US", { weekday: "short" })} ${hm}`;
}
