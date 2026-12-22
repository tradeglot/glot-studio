// "Check a strategy" dialog: the idea in plain words (or a pasted bot workflow), the Binance
// market and the costs. Costs are always stated here: a check without costs is not a check.
import type { Timeframe } from "@glot-studio/data-feed";
import { IN_SAMPLE_PCT } from "../backtest/config";
import { t } from "../i18n";
import { h } from "../ui/dom";
import { CHECK_TIMEFRAMES } from "./market";

export interface CheckInput {
  idea: string;
  symbol: string;
  timeframe: Timeframe;
  bars: number;
  capital: number;
  commissionPct: number;
  slippagePct: number;
}

/** Binance spot taker fee per side, and a small slippage; the user can change both. */
const DEFAULTS = {
  symbol: "BTCUSDT",
  timeframe: "H1" as Timeframe,
  bars: 2000,
  capital: 10000,
  commissionPct: 0.1,
  slippagePct: 0.02,
};
let last: Omit<CheckInput, "idea"> = DEFAULTS;

function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  return h(
    "label",
    { class: "field" },
    h("span", {}, label),
    input,
    hint ? h("small", { class: "muted" }, hint) : null,
  );
}

function num(name: string, value: number, min = 0): HTMLInputElement {
  return h("input", { name, type: "number", value, step: "any", min, required: true });
}

export function askCheck(): Promise<CheckInput | null> {
  const idea = h("textarea", {
    name: "idea",
    rows: 6,
    required: true,
    placeholder: t("check.idea.placeholder"),
  });
  const symbol = h("input", { name: "symbol", value: last.symbol, required: true });
  const timeframe = h(
    "select",
    { name: "timeframe" },
    ...CHECK_TIMEFRAMES.map((tf) =>
      h("option", { value: tf, selected: tf === last.timeframe }, tf),
    ),
  );
  const bars = h(
    "select",
    { name: "bars" },
    ...[1000, 2000, 5000].map((n) =>
      h("option", { value: n, selected: n === last.bars }, n.toLocaleString("en-US")),
    ),
  );
  const capital = num("capital", last.capital, 1);
  const commission = num("commissionPct", last.commissionPct);
  const slippage = num("slippagePct", last.slippagePct);
  const dialog = h(
    "dialog",
    { class: "dialog check-dialog", "aria-labelledby": "check-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "check-title" }, t("check.title")),
      h("p", { class: "muted" }, t("check.intro")),
      field(t("check.idea"), idea, t("check.idea.hint")),
      h(
        "div",
        { class: "row" },
        field(t("check.symbol"), symbol, t("check.symbol.hint")),
        field(t("check.timeframe"), timeframe),
        field(t("check.bars"), bars),
      ),
      h(
        "fieldset",
        {},
        h("legend", {}, t("backtest.costs")),
        h(
          "div",
          { class: "row" },
          field(t("check.capital"), capital),
          field(t("backtest.commission"), commission, t("backtest.perSide")),
          field(t("check.slippage"), slippage, t("check.slippage.hint")),
        ),
      ),
      h(
        "p",
        { class: "muted" },
        t("backtest.split", { inSample: IN_SAMPLE_PCT, outOfSample: 100 - IN_SAMPLE_PCT }),
      ),
      h(
        "div",
        { class: "dialog-actions" },
        h("button", { class: "btn", value: "cancel", formnovalidate: true }, t("common.cancel")),
        h(
          "button",
          { class: "btn btn-primary", value: "run", "data-action": "check-start" },
          t("check.start"),
        ),
      ),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  idea.focus();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (dialog.returnValue !== "run" || !idea.value.trim()) return resolve(null);
      last = {
        symbol: symbol.value.trim().toUpperCase(),
        timeframe: timeframe.value as Timeframe,
        bars: Number(bars.value),
        capital: Number(capital.value),
        commissionPct: Number(commission.value),
        slippagePct: Number(slippage.value),
      };
      resolve({ idea: idea.value.trim(), ...last });
    });
  });
}
