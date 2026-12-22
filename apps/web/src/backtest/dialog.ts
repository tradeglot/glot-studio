// Backtest configuration dialog (design §4.6.3, the parts G1 serves): data file, symbol,
// account, costs. In-sample/out-of-sample is the fixed 70/30 rule and is shown.
import { t } from "../i18n";
import { h } from "../ui/dom";
import { SAMPLE_SYMBOL, isSampleData } from "../workspace/sample-data";
import { IN_SAMPLE_PCT, type BacktestConfig } from "./config";

let last: Omit<BacktestConfig, "entry"> | null = null;

function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  return h(
    "label",
    { class: "field" },
    h("span", {}, label),
    input,
    hint ? h("small", { class: "muted" }, hint) : null,
  );
}

function numberInput(name: string, value: number, step = "any"): HTMLInputElement {
  return h("input", {
    name,
    type: "number",
    value,
    step,
    min: 0,
    required: true,
    inputmode: "decimal",
  });
}

export function askBacktestConfig(
  entry: string,
  dataFiles: string[],
): Promise<BacktestConfig | null> {
  const prev = last && dataFiles.includes(last.dataFile) ? last : null;
  const dataFile = h(
    "select",
    { name: "dataFile" },
    ...dataFiles.map((f) =>
      h(
        "option",
        { value: f, selected: f === prev?.dataFile },
        isSampleData(f) ? `${f} (${t("sample.label")})` : f,
      ),
    ),
  );
  const symbol = h("input", {
    name: "symbol",
    value: prev?.symbol ?? SAMPLE_SYMBOL,
    required: true,
  });
  const capital = numberInput("capital", prev?.capital ?? 10000);
  const currency = h("input", {
    name: "currency",
    value: prev?.currency ?? "USD",
    maxlength: 3,
    required: true,
  });
  const stated =
    prev?.costs.mode === "stated"
      ? prev.costs
      : { spread: 0.02, slippage: 0.01, commissionPct: 0.05 };
  const spread = numberInput("spread", stated.spread);
  const slippage = numberInput("slippage", stated.slippage);
  const commission = numberInput("commissionPct", stated.commissionPct);
  const noCosts = h("input", {
    type: "checkbox",
    name: "noCosts",
    checked: prev?.costs.mode === "none",
  });
  const costInputs = [spread, slippage, commission];
  const syncCosts = () => costInputs.forEach((i) => (i.disabled = noCosts.checked));
  noCosts.addEventListener("change", syncCosts);
  syncCosts();

  const dialog = h(
    "dialog",
    { class: "dialog", "aria-labelledby": "bt-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "bt-title" }, t("backtest.configure")),
      h("p", { class: "muted" }, t("backtest.entry", { file: entry })),
      field(t("backtest.data"), dataFile),
      field(t("backtest.symbol"), symbol),
      h(
        "div",
        { class: "row" },
        field(t("backtest.capital"), capital),
        field(t("backtest.currency"), currency),
      ),
      h(
        "fieldset",
        {},
        h("legend", {}, t("backtest.costs")),
        h(
          "div",
          { class: "row" },
          field(t("backtest.spread"), spread, t("backtest.priceUnits")),
          field(t("backtest.slippage"), slippage, t("backtest.priceUnits")),
          field(t("backtest.commission"), commission, t("backtest.perSide")),
        ),
        h("label", { class: "check" }, noCosts, t("backtest.noCosts")),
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
        h("button", { class: "btn btn-primary", value: "run" }, t("backtest.run")),
      ),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (dialog.returnValue !== "run") return resolve(null);
      const cfg: BacktestConfig = {
        entry,
        dataFile: dataFile.value,
        symbol: symbol.value.trim(),
        capital: Number(capital.value),
        currency: currency.value.trim().toUpperCase(),
        costs: noCosts.checked
          ? { mode: "none" }
          : {
              mode: "stated",
              spread: Number(spread.value),
              slippage: Number(slippage.value),
              commissionPct: Number(commission.value),
            },
      };
      last = cfg;
      resolve(cfg);
    });
  });
}
