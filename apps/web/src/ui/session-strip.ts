// Strip under the chart in the Trader role (C06 footer): the market sessions open now, in the
// person's time zone ("Europe 15:00–23:00", both during an overlap), and how to edit order lines.
import { t } from "../i18n";
import { openSessions, sessionHours } from "../trader/market-sessions";
import { h } from "./dom";

export class SessionStrip {
  readonly el = h("div", { class: "session-strip" });
  private readonly badges = h("span", { class: "session-badges", role: "status" });

  constructor(private readonly now: () => number = Date.now) {
    const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
    this.el.append(
      this.badges,
      h("span", { class: "session-hint muted" }, t("trader.session.hint", { mod })),
    );
    this.render();
    setInterval(() => this.render(), 60_000);
  }

  render(): void {
    const now = this.now();
    const open = openSessions(now);
    const badges = open.map((s) => {
      const [from, to] = sessionHours(s, now);
      return h(
        "span",
        { class: "session-badge", "data-session": s.id },
        t("trader.session.badge", { name: t(`trader.session.${s.id}`), from, to }),
      );
    });
    if (!badges.length)
      badges.push(
        h("span", { class: "session-badge", "data-session": "none" }, t("trader.session.none")),
      );
    this.badges.replaceChildren(...badges);
  }
}

/** Adds the strip under the chart canvas (shown in the Trader role by CSS). */
export function mountSessionStrip(chartPanel: HTMLElement): SessionStrip {
  const strip = new SessionStrip();
  const body = chartPanel.querySelector(".chart-body");
  body?.append(strip.el);
  body?.setAttribute("data-sessions", "");
  return strip;
}
