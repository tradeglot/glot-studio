// The assistant's allowance in the chat, shown like Claude's usage: a small ring button (the window
// closest to its limit) that opens a panel with the rolling 5-hour session and the 7-day window
// (bar, tokens, when each frees up), this conversation's tokens, the model that answered and how
// long the last answer took, and a New conversation button.
import { t } from "../../i18n";
import type { Talk } from "../../trader/talk";
import { clear, h } from "../dom";
import { usageWindow, usedPct } from "./usage-window";

export class UsageBadge {
  readonly el: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private open = false;

  constructor(
    private readonly talk: Talk,
    private readonly onNewChat?: () => void,
  ) {
    this.button = h("button", {
      type: "button",
      class: "usage-btn",
      "aria-expanded": "false",
      "aria-label": t("assistant.usage.title"),
    }) as HTMLButtonElement;
    this.panel = h("div", { class: "usage-panel", hidden: true });
    this.button.addEventListener("click", () => {
      this.open = !this.open;
      this.render();
      if (this.open) void talk.loadUsage().then(() => this.render());
    });
    this.el = h("div", { class: "usage" }, this.button, this.panel);
    this.render();
  }

  render(): void {
    const u = this.talk.usage;
    this.el.hidden = !this.talk.available || !u;
    if (!u) return;
    const pct = usedPct(u);
    clear(this.button);
    const ring = h("span", { class: "usage-ring" });
    ring.style.setProperty("--deg", `${Math.round(((pct ?? 0) / 100) * 360)}deg`);
    this.button.append(ring, pct === null ? "∞" : `${pct}%`);
    this.button.classList.toggle("warn", pct !== null && pct >= 80);
    this.button.setAttribute("aria-expanded", String(this.open));
    this.panel.hidden = !this.open;
    if (this.open) this.fill();
  }

  private fill(): void {
    const u = this.talk.usage!;
    const n = (x: number) => x.toLocaleString("en-US");
    const tokens = (x: number) => t("assistant.usage.tokens", { n: n(x) });
    // An older answer without windows: show its numbers as the session.
    const session = u.session ?? {
      used: u.used,
      limit: u.limit,
      left: u.left,
      resetsAt: u.resetsAt,
    };
    const rows: [string, string][] = [];
    const c = u.conversation;
    if (c)
      rows.push([
        t("assistant.usage.conversation"),
        `${tokens(c.used)} · ${t("assistant.usage.turns", { n: String(c.calls) })}`,
      ]);
    const last = this.talk.last;
    if (last?.model) rows.push([t("assistant.usage.model"), last.model]);
    if (last?.seconds)
      rows.push([
        t("assistant.usage.lastAnswer"),
        t("assistant.usage.seconds", { s: String(last.seconds) }),
      ]);
    const fresh = h(
      "button",
      { type: "button", class: "btn usage-new" },
      t("assistant.attach.newChat"),
    );
    fresh.addEventListener("click", () => {
      this.open = false;
      this.onNewChat?.();
      this.render();
    });
    clear(this.panel);
    this.panel.append(
      h("strong", {}, t("assistant.usage.title")),
      usageWindow(t("assistant.usage.session"), session),
      u.week ? usageWindow(t("assistant.usage.week"), u.week) : "",
      ...rows.map(([k, v]) => h("div", { class: "usage-row" }, h("span", {}, k), h("span", {}, v))),
      h("p", { class: "muted" }, t("assistant.usage.note")),
      ...(this.onNewChat ? [fresh] : []),
    );
  }
}
