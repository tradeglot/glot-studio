// Small parts shared by the market table, its detail panel and the watchlist score column:
// Partner side badge (buy blue, sell orange), state badge (Ready in accent, others muted) and the
// reason line shown when scores are hidden.
import { t, type MessageKey } from "../../i18n";
import type { ScoreStatus } from "../../trader/score-feed";
import type { ScoreState, Signal } from "../../trader/scores";
import { h } from "../dom";

export function sideBadge(s: Signal): HTMLElement {
  return h(
    "span",
    { class: "mk-side", "data-side": s.side },
    t(s.side === "BUY" ? "trader.buy" : "trader.sell"),
  );
}

export function stateBadge(state: ScoreState): HTMLElement {
  return h("span", { class: "mk-state", "data-state": state }, t(`market.state.${state}`));
}

/** Words for a hidden-score status; null when scores are shown. */
export function hiddenText(status: ScoreStatus): string | null {
  if (status === "ok") return null;
  return t(`market.hidden.${status}` as MessageKey);
}
