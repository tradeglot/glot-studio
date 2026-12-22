// Inbox views: the full page with
// Needs you, Done and All tabs (DT10 left), and the compact card with the first three items in
// the Assistant's right column (DT02). Opening an item or its button marks it read.
import { t, type MessageKey } from "../../i18n";
import {
  filterTab,
  needsYou,
  type Inbox,
  type InboxAction,
  type InboxItem,
  type InboxTab,
} from "../../trader/inbox";
import { clear, h } from "../dom";
import { notifyButton } from "../notify";

/** Where an item's button goes; the wiring knows the rail, the chart and the account section. */
export type ActOn = (action: InboxAction) => void;

export function itemText(i: InboxItem): string {
  if (i.key) return t(i.key as MessageKey, i.vars ?? {});
  return i.text ?? "";
}

function timeText(at: number, now = Date.now()): string {
  const d = new Date(at);
  const sameDay = new Date(now).toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  if (sameDay) return hm;
  const day = d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" });
  return `${day} ${hm}`;
}

const ACTION_LABEL: Record<InboxAction["kind"], MessageKey> = {
  view: "trader.inbox.action.view",
  chart: "trader.inbox.action.chart",
  guide: "trader.inbox.action.guide",
};

function row(i: InboxItem, inbox: Inbox, act: ActOn, compact: boolean): HTMLElement {
  const open = () => inbox.markRead(i.id);
  const action = i.action;
  const btn = action
    ? h(
        "button",
        {
          type: "button",
          class: "btn btn-small inbox-act",
          onclick: () => {
            open();
            act(action);
          },
        },
        t(ACTION_LABEL[action.kind]),
      )
    : null;
  const text = h("span", { class: "inbox-text" }, itemText(i));
  text.addEventListener("click", open);
  return h(
    "li",
    {
      class: compact ? "inbox-row inbox-row-compact" : "inbox-row",
      "data-kind": i.kind,
      "data-read": String(i.read),
      "data-needs": String(needsYou(i)),
    },
    h(
      "span",
      { class: "inbox-badge", "data-kind": i.kind },
      t(`trader.inbox.kind.${i.kind}` as MessageKey),
    ),
    text,
    compact
      ? null
      : h(
          "time",
          { class: "inbox-time muted", datetime: new Date(i.at).toISOString() },
          timeText(i.at),
        ),
    btn,
  );
}

/** The Inbox tab of the Assistant section. */
export class InboxView {
  readonly el: HTMLElement;
  private tab: InboxTab = "needs";
  private readonly tabs: HTMLButtonElement[];
  private readonly list = h("ul", { class: "inbox-list" });
  private readonly panel = h(
    "div",
    { class: "inbox-panel", id: "inbox-list", role: "tabpanel" },
    this.list,
  );

  constructor(
    private readonly inbox: Inbox,
    private readonly act: ActOn,
    /** Shown above the list (the A2 proposal cards). */
    top?: HTMLElement,
  ) {
    this.tabs = (["needs", "done", "all"] as InboxTab[]).map((id) =>
      h("button", {
        type: "button",
        role: "tab",
        id: `inbox-tab-${id}`,
        class: "inbox-tab",
        "data-tab": id,
        "aria-controls": "inbox-list",
        onclick: () => this.show(id),
      }),
    );
    const tablist = h(
      "div",
      { class: "inbox-tabs", role: "tablist", "aria-label": t("trader.inbox.tabs") },
      ...this.tabs,
    );
    tablist.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const i = this.tabs.findIndex((b) => b.dataset.tab === this.tab);
      const step = e.key === "ArrowRight" ? 1 : this.tabs.length - 1;
      const next = this.tabs[(i + step) % this.tabs.length]!;
      this.show(next.dataset.tab as InboxTab);
      next.focus();
    });
    const head = h(
      "div",
      { class: "inbox-head" },
      tablist,
      h(
        "div",
        { class: "inbox-tools" },
        h(
          "button",
          { type: "button", class: "btn btn-small", onclick: () => inbox.markAllRead() },
          t("trader.inbox.markAll"),
        ),
        notifyButton(),
      ),
    );
    this.el = h("div", { class: "inbox-view" }, head, top ?? "", this.panel);
    inbox.subscribe(() => this.paint());
    this.paint();
  }

  show(tab: InboxTab): void {
    this.tab = tab;
    this.paint();
  }

  private paint(): void {
    const needs = this.inbox.count();
    for (const b of this.tabs) {
      const id = b.dataset.tab as InboxTab;
      const on = id === this.tab;
      b.textContent =
        id === "needs"
          ? t("trader.inbox.tab.needs", { n: needs })
          : t(`trader.inbox.tab.${id}` as MessageKey);
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) this.panel.setAttribute("aria-labelledby", b.id);
    }
    clear(this.list);
    const items = filterTab(this.inbox.list(), this.tab).slice(0, 200);
    for (const i of items) this.list.append(row(i, this.inbox, this.act, false));
    if (!items.length)
      this.list.append(
        h(
          "li",
          { class: "inbox-empty muted" },
          t(this.tab === "needs" ? "trader.inbox.empty.needs" : "trader.inbox.empty"),
        ),
      );
  }
}

/** The compact "Inbox (n)" card: the first three items, needing-you ones first. */
export function inboxCard(inbox: Inbox, act: ActOn, openAll: () => void): HTMLElement {
  const title = h("h3", { class: "assistant-card-title", id: "assistant-inbox-title" });
  const list = h("ul", { class: "inbox-list inbox-list-compact" });
  const paint = () => {
    title.textContent = t("trader.inbox.card", { n: inbox.count() });
    const all = inbox.list();
    const first = [...all.filter(needsYou), ...all.filter((i) => !needsYou(i))].slice(0, 3);
    clear(list);
    for (const i of first) list.append(row(i, inbox, act, true));
    if (!first.length)
      list.append(h("li", { class: "inbox-empty muted" }, t("trader.inbox.empty.needs")));
  };
  inbox.subscribe(paint);
  paint();
  return h(
    "section",
    { class: "assistant-card inbox-card", "aria-labelledby": "assistant-inbox-title" },
    h(
      "div",
      { class: "assistant-card-head" },
      title,
      h(
        "button",
        { type: "button", class: "btn btn-small", onclick: openAll },
        t("trader.inbox.open"),
      ),
    ),
    list,
  );
}
