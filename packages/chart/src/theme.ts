// Chart colors from the brand CSS variables (--tg-*), read from the host element so the chart
// follows the page theme. No literal colors here (brand rule 9).

export interface ChartTheme {
  bg: string;
  text: string;
  muted: string;
  grid: string;
  up: string;
  down: string;
  /** Buy and sell colors for order lines (brand market tokens; never the viewer's candle preset). */
  buy: string;
  sell: string;
  /** Text on an up or down colored label (the current price on the axis). */
  onCandle: string;
  accent: string;
  font: string;
  mono: string;
  series: string[];
}

export function readTheme(el: Element): ChartTheme {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const accent = v("--tg-text-accent");
  const text = v("--tg-text");
  const muted = v("--tg-muted");
  return {
    bg: v("--tg-bg"),
    text,
    muted,
    grid: v("--tg-border"),
    up: v("--tg-chart-candle-up"),
    down: v("--tg-chart-candle-down"),
    buy: v("--tg-market-buy-fill") || v("--tg-chart-candle-up"),
    sell: v("--tg-market-sell-fill") || v("--tg-chart-candle-down"),
    onCandle: v("--tg-market-buy-on") || v("--tg-bg"),
    accent,
    font: v("--tg-font-ui") || "sans-serif",
    mono: v("--tg-font-mono") || "monospace",
    // Lines: accent, then text, then muted. Never gold or teal (money modes only).
    series: [accent, text, muted],
  };
}
