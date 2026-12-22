// Candle color presets, a per-viewer chart setting (Lucid's decision, 2026-12-04): the default
// stays the brand pair (blue up, orange down); other presets change only the candles of this
// viewer's chart, never buy/sell buttons or profit/loss colors. Colors live in chart.css as
// `[data-candles=...]` overrides of --tg-chart-candle-up/down.
import { t, type MessageKey } from "../i18n";
import { h } from "./dom";

export const CANDLE_PRESETS: [string, MessageKey][] = [
  ["brand", "chart.candles.brand"],
  ["standard", "chart.candles.standard"],
  ["classic", "chart.candles.classic"],
];

const KEY = "glot-studio.candles";

function saved(): string {
  try {
    const v = localStorage.getItem(KEY);
    return CANDLE_PRESETS.some(([id]) => id === v) ? v! : "brand";
  } catch {
    return "brand";
  }
}

const selects: HTMLSelectElement[] = [];

export function currentCandles(): string {
  return selects[0]?.value ?? saved();
}

/** Picks a preset from elsewhere (Settings): updates the chart toolbar select and the chart. */
export function chooseCandles(id: string): void {
  for (const s of selects) {
    s.value = id;
    s.dispatchEvent(new Event("change"));
  }
}

/** A select for the chart toolbar; applies the saved preset to `target` right away. */
export function candleSelect(target: HTMLElement, onChange: () => void): HTMLSelectElement {
  const apply = (id: string) => {
    if (id === "brand") delete target.dataset.candles;
    else target.dataset.candles = id;
  };
  const current = saved();
  apply(current);
  const select = h(
    "select",
    { class: "chart-candles", "aria-label": t("chart.candles"), title: t("chart.candles") },
    ...CANDLE_PRESETS.map(([id, key]) =>
      h("option", { value: id, selected: id === current }, t(key)),
    ),
  );
  selects.push(select);
  select.addEventListener("change", () => {
    apply(select.value);
    try {
      localStorage.setItem(KEY, select.value);
    } catch {
      // storage blocked: the choice lasts for this page
    }
    onChange();
  });
  return select;
}
