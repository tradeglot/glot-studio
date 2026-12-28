// The Signals tab: sign in to TradeGlot, the partner's latest signals for the pair on screen, and
// which pairs to be told about. The background worker does the asking (signal-worker.ts).
import { num, priceDigits } from "../format";
import type { T } from "../i18n";
import { ask } from "../messages";
import {
  MAX_WATCHES,
  barTime,
  pairOf,
  symbolFor,
  watchId,
  type Offer,
  type Partner,
  type Signal,
} from "../signals";
import { pairLabel } from "../pair";
import type { Saved } from "../storage";
import { h } from "./dom";
import type { Model } from "./model";

const REFRESH_MS = 60_000;

type Answer = { signals: Signal[] } | { error: string } | "waiting";

export class SignalsView {
  readonly el = h("div", { class: "view" });
  private partner: Partner | null | undefined;
  private offer: Offer | null = null;
  private offerError: string | null = null;
  private answer: Answer = "waiting";
  /** The pair and timeframe `answer` is for. */
  private shown = "";
  private visible = false;
  /** Signals whose reasons are unfolded, kept over the minute refresh. */
  private readonly unfolded = new Set<string>();
  private busy = false;
  private failed = false;

  constructor(
    private readonly model: Model,
    private readonly t: T,
  ) {
    chrome.storage.onChanged.addListener((c, area) => {
      if (area !== "local" || !(c.account || c.watches)) return;
      if (c.account) {
        model.saved.account = (c.account.newValue as Saved["account"] | undefined) ?? "out";
        this.offer = null;
        this.shown = "";
      }
      if (c.watches)
        model.saved.watches = (c.watches.newValue as Saved["watches"] | undefined) ?? [];
      this.draw();
      if (c.account) void this.refresh();
    });
    setInterval(() => {
      if (!document.hidden) void this.refresh();
    }, REFRESH_MS);
  }

  /** The tab was opened or left; nothing is asked while it is closed. */
  show(on: boolean): void {
    if (on === this.visible) return;
    this.visible = on;
    if (!on) return;
    this.draw();
    void this.refresh();
  }

  /** The pair or timeframe may have changed. */
  update(): void {
    if (!this.visible || this.shown === this.key) return;
    this.draw();
    void this.refresh();
  }

  private get symbol(): string | null {
    const { pair } = this.model;
    return pair && this.offer ? symbolFor(pair, this.offer.symbols) : null;
  }

  private get key(): string {
    const { pair, saved } = this.model;
    return `${pair ? pairLabel(pair) : ""}|${saved.timeframe}`;
  }

  private async refresh(): Promise<void> {
    if (!this.visible) return;
    try {
      this.partner ??= await ask<Partner | null>({ type: "hub/partner" });
      if (!this.partner || this.model.saved.account !== "in") return;
      this.offerError = null;
      this.offer ??= await ask<Offer>({ type: "hub/offer" });
    } catch (e) {
      this.offerError = reason(e);
      return;
    } finally {
      this.draw();
    }
    const { key, symbol, offer } = this;
    const timeframe = this.model.saved.timeframe;
    if (key !== this.shown) this.answer = "waiting";
    this.shown = key;
    if (!symbol || !offer.timeframes.includes(timeframe)) return this.draw();
    this.draw();
    let next: Answer;
    try {
      next = { signals: await ask<Signal[]>({ type: "hub/signals", symbol, timeframe }) };
    } catch (e) {
      next = { error: reason(e) };
    }
    if (key !== this.key) return; // the person moved on meanwhile
    this.answer = next;
    this.draw();
  }

  private draw(): void {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
    this.el.replaceChildren(...this.content().filter((n) => n !== null));
    if (focused) this.el.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }

  private content(): (HTMLElement | null)[] {
    const { t, partner } = this;
    const { account, timeframe } = this.model.saved;
    if (partner === null) return [h("p", { class: "hint" }, t("signals.noPartner"))];
    if (account !== "in") return this.signedOut(partner?.name ?? "");
    if (this.offerError) return [this.trouble(this.offerError), this.foot()];
    if (!partner || !this.offer) return [h("p", { class: "muted" }, t("signals.loading"))];
    const { symbol, offer } = this;
    return [
      h("h2", {}, t("signals.from", { partner: partner.name })),
      !symbol
        ? this.choices(
            t("signals.otherPair", { pair: this.model.pair ? pairLabel(this.model.pair) : "?" }),
            offer.symbols
              .map((s) => pairOf(s))
              .map((p) => [pairLabel(p), () => this.model.pick(p)]),
          )
        : !offer.timeframes.includes(timeframe)
          ? this.choices(
              t("signals.otherFrame", { tf: timeframe }),
              offer.timeframes.map((tf) => [tf, () => this.model.setTimeframe(tf)]),
            )
          : null,
      ...(symbol && offer.timeframes.includes(timeframe) ? this.list(symbol) : []),
      ...this.watches(),
      this.foot(),
    ];
  }

  private signedOut(name: string): HTMLElement[] {
    const { t } = this;
    const ended = this.model.saved.account === "ended";
    const partner = name || t("signals.aPartner");
    return [
      h("h2", {}, t("signals.title")),
      h("p", {}, ended ? t("signals.ended") : t("signals.intro", { partner })),
      h("p", { class: "muted" }, t("signals.introReads")),
      h(
        "button",
        {
          type: "button",
          class: "primary",
          "data-key": "sign-in",
          disabled: this.busy,
          onclick: () => void this.signIn(),
        },
        t(this.busy ? "signals.signingIn" : "signals.signIn"),
      ),
      h("p", { class: "problem", role: "alert", hidden: !this.failed }, t("signals.notSignedIn")),
    ];
  }

  private async signIn(): Promise<void> {
    this.busy = true;
    this.failed = false;
    this.draw();
    const done = await ask<boolean>({ type: "hub/sign-in" }).catch(() => false);
    this.busy = false;
    this.failed = !done;
    this.draw();
  }

  private choices(text: string, buttons: [string, () => void][]): HTMLElement {
    return h(
      "div",
      { class: "hint stack" },
      h("p", {}, text),
      h(
        "div",
        { class: "tools wrap" },
        ...buttons.map(([label, onclick]) =>
          h(
            "button",
            { type: "button", class: "small", "data-key": `go-${label}`, onclick },
            label,
          ),
        ),
      ),
    );
  }

  private trouble(text: string): HTMLElement {
    const { t } = this;
    return h(
      "div",
      { class: "stack" },
      h("p", { class: "problem", role: "alert" }, t("signals.failed", { reason: text })),
      h(
        "button",
        { type: "button", class: "small", "data-key": "retry", onclick: () => void this.refresh() },
        t("feed.retry"),
      ),
    );
  }

  private list(symbol: string): HTMLElement[] {
    const { t, answer } = this;
    const { watches, timeframe } = this.model.saved;
    const label = pairLabel(pairOf(symbol));
    const id = watchId(symbol, timeframe);
    const on = watches.some((w) => w.id === id);
    const full = !on && watches.length >= MAX_WATCHES;
    const bell = h(
      "button",
      {
        type: "button",
        class: "switch",
        "aria-pressed": String(on),
        "aria-label": t("signals.notifyLabel", { name: `${label} ${timeframe}` }),
        "data-key": "notify",
        disabled: full,
        onclick: () => void (on ? this.unwatch(id) : this.watch(symbol, label)),
      },
      t(on ? "chart.on" : "chart.off"),
    );
    const cards =
      answer === "waiting"
        ? h("p", { class: "muted" }, t("signals.loading"))
        : "error" in answer
          ? this.trouble(answer.error)
          : answer.signals.length
            ? h("ul", { class: "cards" }, ...answer.signals.map((s) => this.card(s)))
            : h("p", { class: "muted" }, t("signals.none", { pair: label, tf: timeframe }));
    return [
      h(
        "div",
        { class: "card row" },
        h(
          "div",
          {},
          h("strong", {}, t("signals.notify", { name: `${label} ${timeframe}` })),
          h("p", { class: "muted" }, t(full ? "signals.full" : "signals.notifyHint")),
        ),
        bell,
      ),
      cards,
    ];
  }

  private card(s: Signal): HTMLLIElement {
    const { t } = this;
    const p = (x: number) => num(x, priceDigits(x));
    const row = (name: string, value: string) => [
      h("dt", {}, name),
      h("dd", { class: "mono" }, value),
    ];
    const time = s.utc ? barTime(s) : t("signals.serverTime", { time: barTime(s) });
    return h(
      "li",
      { class: "card" },
      h(
        "div",
        { class: "row" },
        h(
          "strong",
          { class: "side", "data-side": s.side.toLowerCase() },
          `${t(s.side === "BUY" ? "signals.buy" : "signals.sell")} ${p(s.entry)}`,
        ),
        h("span", { class: "muted" }, time),
      ),
      h(
        "dl",
        { class: "values" },
        ...(s.stop === null ? [] : row(t("risk.stop"), p(s.stop))),
        ...s.targets.flatMap((x, k) => row(t("signals.target", { n: k + 1 }), p(x))),
        ...(s.score === null ? [] : row(t("signals.scoreName"), `${s.score}/100`)),
        ...(s.aiScore === null ? [] : row(t("signals.aiScore"), `${s.aiScore}/100`)),
        ...(s.strategy ? row(t("signals.strategy"), s.strategy) : []),
      ),
      !s.closed && h("p", { class: "muted" }, t("signals.running")),
      s.reasons.length > 0 &&
        h(
          "details",
          {
            open: this.unfolded.has(s.id),
            ontoggle: (e: Event) =>
              (e.target as HTMLDetailsElement).open
                ? this.unfolded.add(s.id)
                : this.unfolded.delete(s.id),
          },
          h("summary", { "data-key": `why-${s.id}` }, t("signals.why")),
          h("ul", {}, ...s.reasons.map((r) => h("li", {}, r))),
        ),
    );
  }

  private watch(symbol: string, label: string): Promise<unknown> {
    const { timeframe } = this.model.saved;
    return ask({
      type: "hub/watch",
      watch: {
        id: watchId(symbol, timeframe),
        symbol,
        label,
        timeframe,
        seen: null,
        newest: 0,
        checkedAt: null,
        problem: null,
      },
    }).catch(() => undefined);
  }

  private unwatch(id: string): Promise<unknown> {
    return ask({ type: "hub/unwatch", id }).catch(() => undefined);
  }

  private watches(): HTMLElement[] {
    const { t } = this;
    const { watches } = this.model.saved;
    if (!watches.length) return [];
    return [
      h("h2", {}, t("signals.watching")),
      h(
        "ul",
        { class: "cards" },
        ...watches.map((w) => {
          const name = `${w.label} ${w.timeframe}`;
          return h(
            "li",
            { class: "card" },
            h(
              "div",
              { class: "row" },
              h("strong", {}, name),
              h(
                "button",
                {
                  type: "button",
                  class: "icon",
                  "aria-label": t("signals.unwatch", { name }),
                  "data-key": `x-${w.id}`,
                  onclick: () => void this.unwatch(w.id),
                },
                "×",
              ),
            ),
            w.problem !== null &&
              h("p", { class: "problem" }, t("alerts.problem", { reason: w.problem })),
          );
        }),
      ),
    ];
  }

  private foot(): HTMLElement {
    const { t, answer } = this;
    const delay = typeof answer === "object" && "signals" in answer ? answer.signals[0]?.delay : 0;
    return h(
      "div",
      { class: "stack" },
      delay ? h("p", { class: "muted" }, t("signals.delay", { n: delay })) : null,
      h("p", { class: "muted" }, t("signals.note", { partner: this.partner?.name ?? "TradeGlot" })),
      h(
        "button",
        {
          type: "button",
          class: "link",
          "data-key": "sign-out",
          onclick: () => void ask({ type: "hub/sign-out" }).catch(() => undefined),
        },
        t("signals.signOut"),
      ),
    );
  }
}

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e));
