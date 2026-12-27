// Assistant chat (C11, DT02 left): the person types or says a command; the assistant answers with
// text, a draft card to hold, or chips asking what an unknown word means (picking one saves it, no
// confirm step). Voice only fills the box. Files and links attached with "+" go to chat mode
// (composer.ts). Messages are kept in `glot.trader.chat.v1`.
import type { Timeframe } from "@glot-studio/data-feed";
import { t } from "../../i18n";
import type { Assistant, Reply } from "../../trader/assistant";
import type { ChatStore, Message } from "../../trader/chat-store";
import type { Attachment, Talk } from "../../trader/talk";
import { progressText } from "./progress";
import { clear, h } from "../dom";
import { ChatChart } from "./chat-chart";
import { draftCard, type CardDeps } from "./draft-card";
import { Composer } from "./composer";
import { WaitLine } from "../wait-line";
import { WAITS } from "../wait-time";
import { codeCard, type CodeActions } from "./code-card";
import { reportCard } from "./report-card";
import { UsageBadge } from "./usage-badge";

/** Chat charts that keep a live feed at once. */
const LIVE_CHARTS = 2;

export interface ChatDeps {
  assistant: Assistant;
  store: ChatStore;
  card: Omit<CardDeps, "changed">;
  /** Chat mode, for the allowance meter under the chat; absent without it. */
  talk?: Talk;
  /** Shows a symbol on the Market chart, at `tf` when given. */
  openChart: (symbol: string, tf?: Timeframe) => void;
  /** Puts a program from the chat on the chart or in the library. */
  code: CodeActions;
}

export class ChatView {
  readonly el: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly log: HTMLElement;
  private busy = false;
  private readonly note: HTMLElement;
  private readonly badge: UsageBadge | null;
  /** Charts in the chat, oldest first; only the newest LIVE_CHARTS keep their feed. */
  private charts: ChatChart[] = [];

  constructor(private readonly deps: ChatDeps) {
    this.log = h("div", {
      class: "chat-log",
      role: "log",
      "aria-live": "polite",
      "aria-label": t("assistant.chat"),
      tabindex: "0",
    });
    const composer = new Composer({
      send: (text, files, names) => void this.say(text, undefined, files, names),
      newChat: () => this.newChat(),
      note: (text) => this.add({ who: "assistant", text }),
    });
    this.input = composer.input;
    const form = composer.el;
    this.note = h("p", { class: "chat-note muted" }, t("assistant.understanding"));
    this.badge = deps.talk ? new UsageBadge(deps.talk, () => this.newChat()) : null;
    const foot = h("div", { class: "chat-foot" }, this.note, this.badge?.el ?? "");
    this.el = h("div", { class: "chat-panel" }, this.log, form, foot);
    void deps.talk?.loadUsage().then(() => this.showUsage());
    deps.talk?.onChange(() => {
      this.showUsage();
      void deps.talk?.loadUsage().then(() => this.showUsage());
      this.morningIfDue();
    });
    queueMicrotask(() => this.morningIfDue());
    const msgs = deps.store.messages;
    const liveFrom = msgs.filter((m) => m.chart).length - LIVE_CHARTS;
    let n = 0;
    for (const m of msgs) this.log.append(this.message(m, Boolean(m.chart) && n++ >= liveFrom));
    if (!deps.store.messages.length) this.log.append(this.welcome());
    this.openAtLatest();
  }

  /** A hidden log loses its scroll position: each time it shows again, it shows the last message. */
  private openAtLatest(): void {
    if (typeof ResizeObserver === "undefined") return;
    let shown = false;
    new ResizeObserver(() => {
      const now = this.log.clientHeight > 0;
      if (now && !shown) this.log.scrollTop = this.log.scrollHeight;
      shown = now;
    }).observe(this.log);
  }

  /** Sends what the person typed (or picked) and adds the assistant's answer. */
  async say(
    text: string,
    answer?: () => Promise<Reply[]>,
    files: Attachment[] = [],
    names: string[] = [],
  ): Promise<void> {
    const said = text.trim();
    if (!said || this.busy) return;
    this.busy = true;
    this.input.value = "";
    this.log.querySelector(".chat-welcome")?.remove();
    this.add({ who: "me", text: names.length ? `${said} · 📎 ${names.join(", ")}` : said });
    const wait = new WaitLine(
      files.length ? "chat/files" : "chat",
      WAITS.chat,
      t(files.length ? "assistant.attach.reading" : "assistant.talk.thinking"),
    );
    /** The answer written so far, above the wait line. */
    const live = h("p", { class: "chat-live", hidden: true });
    this.log.append(live, wait.el);
    this.log.scrollTop = this.log.scrollHeight;
    // Only model answers count toward the usual time: plain commands are read at once.
    const lastAnswer = this.deps.talk?.last;
    let answered = false;
    const off = this.deps.talk?.onProgress((e) => {
      const writing = e.stage === "writing" && Boolean(e.text);
      live.hidden = !writing;
      live.textContent = writing ? e.text! : "";
      wait.say(writing ? t("wait.writing") : progressText(e));
      this.log.scrollTop = this.log.scrollHeight;
    });
    try {
      const replies = await (answer ?? (() => this.deps.assistant.answer(said, files)))();
      answered = this.deps.talk?.last !== lastAnswer;
      live.remove();
      wait.end(answered);
      for (const r of replies) this.add(r);
    } finally {
      off?.();
      live.remove();
      if (!answered) wait.end(false);
      this.busy = false;
      this.showUsage();
    }
  }

  /** Once a day the chat offers the morning report (Talk.morningDue); it is made, and uses
   * tokens, only when the person taps the offer. The offer is not kept in the chat history. */
  private morningIfDue(): void {
    if (this.busy || !this.deps.talk?.morningDue()) return;
    const q = t("assistant.morning.ask");
    const offer = h(
      "div",
      { class: "chat-msg", "data-who": "assistant" },
      h("p", { class: "chat-text" }, t("assistant.morning.offer")),
    );
    const row = h("div", { class: "chat-chips", role: "group", "aria-label": q });
    row.append(
      this.chip(t("assistant.morning.make"), () => {
        if (this.busy) return;
        offer.remove();
        void this.say(q, () => this.deps.assistant.morning(q));
      }),
    );
    offer.append(row);
    this.log.append(offer);
    this.log.scrollTop = this.log.scrollHeight;
  }

  /** Starts a new conversation: the model forgets the earlier messages; tokens count anew. */
  private newChat(): void {
    this.deps.talk?.newChat();
    this.add({ who: "assistant", text: t("assistant.attach.newChatDone") });
    this.showUsage();
  }

  /** What reads the person's words, and the allowance button once chat mode is known. */
  private showUsage(): void {
    const talk = this.deps.talk;
    this.note.textContent = t(talk?.available ? "assistant.talk.on" : "assistant.understanding");
    this.badge?.render();
  }

  private add(r: Reply): void {
    const m = this.deps.store.add(r);
    this.log.append(this.message(m, true));
    this.log.scrollTop = this.log.scrollHeight;
  }

  private welcome(): HTMLElement {
    return h("p", { class: "chat-welcome muted" }, t("assistant.welcome"));
  }

  private chart(
    symbol: string,
    tf: Timeframe,
    live: boolean,
    levels: { price: number; label: string }[] = [],
  ): HTMLElement {
    const c = new ChatChart(
      symbol,
      tf,
      { valueOf: (s) => this.deps.card.session.valueOf(s), openChart: this.deps.openChart },
      live,
      levels,
    );
    if (live) {
      this.charts.push(c);
      while (this.charts.length > LIVE_CHARTS) this.charts.shift()!.stop();
    }
    return c.el;
  }

  private message(m: Message, live = false): HTMLElement {
    const el = h(
      "div",
      { class: "chat-msg", "data-who": m.who },
      m.text ? h("p", { class: "chat-text" }, m.who === "me" ? `› ${m.text}` : m.text) : null,
    );
    if (m.card)
      el.append(draftCard(m.card, { ...this.deps.card, changed: () => this.deps.store.touch() }));
    if (m.chips && !m.chips.done) el.append(this.chips(m));
    if (m.chart) el.append(this.chart(m.chart, m.tf ?? "M5", live));
    if (m.report?.code) el.append(codeCard(m.report.code, this.deps.code));
    else if (m.report)
      el.append(
        reportCard(m.report, (b) =>
          this.deps.card.session.valueOf(b.symbol)
            ? this.chart(b.symbol, b.tf, live, b.levels)
            : null,
        ),
      );
    return el;
  }

  private chips(m: Message): HTMLElement {
    const c = m.chips!;
    const row = h("div", {
      class: "chat-chips",
      role: "group",
      "aria-label": t("assistant.chipsLabel"),
    });
    const pick = (label: string, answer: () => Promise<Reply[]>) => () => {
      if (this.busy) return;
      c.done = true;
      this.deps.store.touch();
      clear(row);
      row.remove();
      void this.say(label, answer);
    };
    const a = this.deps.assistant;
    for (const s of c.symbols)
      row.append(
        this.chip(
          s,
          pick(s, () => a.learn(c.word, s, c.text)),
          "symbol",
        ),
      );
    row.append(
      this.chip(
        t("assistant.chip.price"),
        pick(t("assistant.chip.price"), async () => [await a.priceOfChart()]),
      ),
      this.chip(
        t("assistant.chip.skip"),
        pick(t("assistant.chip.skip"), async () => [
          { who: "assistant", text: t("assistant.reply.skipped", { word: c.word }) },
        ]),
        "skip",
      ),
    );
    return row;
  }

  private chip(label: string, onclick: () => void, kind = "action"): HTMLElement {
    return h("button", { type: "button", class: "chat-chip", "data-kind": kind, onclick }, label);
  }
}
