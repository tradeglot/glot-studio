// Wires the typed and spoken commands (C04, C11, C14): one dictionary and one reader for the
// command box and the assistant chat. Signed in, the person's words come from TradeGlot ID and the
// hub reader is tried first; signed out, or when ID fails, everything runs in this browser. Draft
// ticket fills the paper ticket and focuses it; nothing here sends an order.
import type { Timeframe } from "@glot-studio/data-feed";
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import { t } from "../i18n";
import type { CodeActions } from "../ui/assistant/code-card";
import { mountAssistant, type AssistantExtras } from "../ui/assistant/section";
import type { ChartPanel } from "../ui/chart-panel";
import type { CommandBox } from "../ui/symbol-search";
import { toast } from "../ui/toast";
import type { Ticket } from "../ui/ticket/ticket";
import type { TraderRail } from "../ui/trader-rail";
import { provideSection } from "../ui/trader-sections";
import { Assistant, knownSymbols } from "./assistant";
import { ChatStore } from "./chat-store";
import { readLocal, withPrices, type OrderCommand } from "./command";
import { Lexicon, type LexiconApi, type WordKind } from "./lexicon";
import { loadPartners } from "./auto-wire";
import { TIMEFRAMES as AUTO_TFS, type Timeframe as AutoTf } from "./auto-sessions";
import { hubStream } from "./hub-stream";
import { Talk, type HubCall } from "./talk";
import { planWatch, startWatch } from "./watch";

/** Server sessions take M1, M5, M15, H1, H4, D1: M30 becomes H1. */
const autoTf = (tf: Timeframe): AutoTf =>
  (AUTO_TFS as readonly string[]).includes(tf) ? (tf as AutoTf) : "H1";
import { fmtLots } from "./paper-math";
import type { PaperSession } from "./paper-session";

function browserStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

const lexiconApi: LexiconApi = {
  list: async () =>
    (
      await accountApi<{
        words: { word: string; kind: WordKind; meaning: string; updatedAt?: number }[];
      }>("account/lexicon")
    ).words ?? [],
  put: async (word, kind, meaning) =>
    void (await accountApi(`account/lexicon/${encodeURIComponent(word)}`, {
      method: "PUT",
      body: { kind, meaning },
    })),
  remove: async (word) =>
    void (await accountApi(`account/lexicon/${encodeURIComponent(word)}`, { method: "DELETE" })),
};

/** The hub reader through the Studio's account proxy. */
const hubParse = (text: string): Promise<unknown> =>
  accountApi("account/hub/assistant_parse", {
    method: "POST",
    body: { arguments: { text, symbols: [...knownSymbols()].slice(0, 200) } },
  });

/** One hub tool through the Studio's account bridge (K1); the chat streams its progress. */
const hubCall: HubCall = (tool, args, onEvent) =>
  onEvent && tool === "assistant_chat"
    ? hubStream(tool, args, onEvent)
    : accountApi(`account/hub/${tool}`, { method: "POST", body: { arguments: args } });

export interface AssistantWiring {
  rail: TraderRail;
  session: PaperSession;
  ticket: Ticket;
  chart: ChartPanel;
  bar: { setCommand: (c: CommandBox) => void } | undefined;
  /** Inbox, price alerts and morning report views (`inbox-wire.ts`). */
  extras: AssistantExtras;
  code: CodeActions;
}

export function wireAssistant(w: AssistantWiring): void {
  const lexicon = new Lexicon(browserStorage());
  let signedIn = false;
  const talk = new Talk(() => (signedIn ? hubCall : null));
  const assistant = new Assistant({
    lexicon,
    session: w.session,
    // With chat on, the local reader runs commands at once and chat takes the rest; the extra
    // The language model's reading cost 3 to 5 s per sentence.
    remote: () => (signedIn && !talk.available ? hubParse : null),
    talk,
  });
  void loadAccount()
    .then(async (me) => {
      if (!me.user) return;
      signedIn = true;
      talk.changed(); // a chat panel built before sign-in finished shows chat mode and the allowance now
      await lexicon.useAccount(lexiconApi);
    })
    .catch(() => undefined);

  const showSymbol = (symbol: string, tf?: Timeframe): boolean => {
    const value = w.session.valueOf(symbol);
    if (!value) return false;
    if (value !== w.chart.pick.data || (tf && tf !== w.chart.pick.timeframe))
      w.chart.selectData(value, tf);
    w.rail.show("market");
    return true;
  };

  const openTicket = async (o: OrderCommand): Promise<void> => {
    if (!o.symbol || !showSymbol(o.symbol)) {
      toast(t("assistant.reply.noMarket", { symbol: o.symbol ?? "" }), "problem");
      return;
    }
    const symbol = o.symbol;
    const needsPrice = o.slDist !== null || o.tpDist !== null;
    const last = needsPrice ? await w.session.whenQuoted(symbol) : null;
    const c = withPrices(o, last, w.session.scale(symbol));
    w.ticket.fill(
      { side: c.side, type: c.type, lots: c.lots, price: c.price, sl: c.sl, tp: c.tp },
      w.session.scale(symbol),
    );
  };

  /** Starts a server watch: the partner's strategy when it is offered, else the built-in rule. */
  const watch = async (symbol: string, tf: Timeframe): Promise<{ ok: boolean; text: string }> => {
    if (!signedIn) return { ok: false, text: t("assistant.watch.signIn") };
    const partners = await loadPartners().catch(() => null);
    const list = partners && "strategies" in partners ? partners.strategies : null;
    const plan = planWatch(symbol, autoTf(tf), list);
    const out = await startWatch(plan, w.session.account.rules.maxRiskPct);
    if (!out.ok) return { ok: false, text: t(out.key, out.vars) };
    const how = plan.strategyName ?? t("assistant.watch.rule");
    return { ok: true, text: t("assistant.watch.started", { symbol, tf: plan.tf, how }) };
  };

  provideSection("assistant", (host) => {
    mountAssistant(
      host,
      {
        assistant,
        talk,
        lexicon,
        store: new ChatStore(browserStorage()),
        card: { session: w.session, openTicket: (o) => void openTicket(o), startWatch: watch },
        openChart: (symbol, tf) => void showSymbol(symbol, tf),
        code: w.code,
      },
      w.extras,
    );
  });

  w.bar?.setCommand({
    read: (query) => {
      const r = readLocal(query, lexicon.all(), knownSymbols());
      const c = r.command;
      if (c?.kind !== "order") return null;
      const side = t(c.side === "BUY" ? "trader.buy" : "trader.sell");
      return { label: `${side} ${fmtLots(c.lots)} ${c.symbol ?? ""}`.trim(), symbol: c.symbol };
    },
    draft: (query) =>
      void assistant.read(query).then((r) => {
        if (r.command?.kind === "order") return openTicket(r.command);
        toast(t("assistant.reply.notOrder"), "problem");
      }),
  });
}
