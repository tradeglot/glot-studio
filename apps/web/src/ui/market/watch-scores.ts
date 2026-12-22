// Partner score column of the watchlist: the score 0–100 at the right of each row with the state in its label, "–" when there is
// none, and a status line: the third-party label when scores show, else why they are hidden
// (signed out, the C25 footer says it; accounts off, nothing).
// Also puts the "Expand" button that opens the market table in the watchlist head.
import { t } from "../../i18n";
import type { ScoreFeed } from "../../trader/score-feed";
import { signalState } from "../../trader/scores";
import { paperSymbol } from "../../trader/paper-session";
import { h } from "../dom";
import type { Watchlist } from "../watchlist";
import { hiddenText } from "./badges";

export function mountWatchScores(
  list: Watchlist,
  feed: ScoreFeed,
  last: (value: string, symbol: string) => number | null,
  expand: () => void,
): () => void {
  const head = list.el.querySelector(".watch-head");
  const button = h(
    "button",
    {
      type: "button",
      class: "btn btn-ghost watch-expand",
      title: t("market.expandHint"),
      "data-action": "market-expand",
      onclick: expand,
    },
    t("market.expand"),
  );
  head?.querySelector(".watch-close")?.before(button);

  const paint = () => {
    for (const row of list.el.querySelectorAll<HTMLElement>(".watch-row[data-value]")) {
      const open = row.querySelector(".watch-open");
      if (!open) continue;
      let cell = open.querySelector<HTMLElement>(".watch-score");
      if (!cell) {
        cell = h("span", { class: "watch-score" });
        open.append(cell);
      }
      const symbol = paperSymbol(row.dataset.value ?? "");
      const s = feed.shown && symbol ? feed.signals.get(symbol) : undefined;
      if (!s || !symbol) {
        cell.textContent = "\u2013";
        cell.title = t("market.score.none");
        delete cell.dataset.state;
        continue;
      }
      const state = signalState(s, last(row.dataset.value ?? "", symbol));
      cell.textContent = String(s.score);
      cell.dataset.state = state;
      cell.title = t("market.score.label", { score: s.score, state: t(`market.state.${state}`) });
    }
    // Signed out, the footer of ui/trader-signed-out.ts already says why; accounts off, nothing.
    let note = list.el.querySelector<HTMLElement>(".watch-score-status");
    if (!note) {
      note = h("p", { class: "watch-score-status muted", role: "status" });
      list.el.append(note);
    }
    note.hidden = feed.status === "accountsOff" || feed.status === "signedOut";
    note.textContent =
      feed.status === "loading"
        ? t("market.hidden.loading")
        : (hiddenText(feed.status) ?? t("market.label"));
  };
  list.onRender = paint;
  feed.subscribe(paint);
  paint();
  return paint;
}
