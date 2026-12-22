// Prices and tickers in page titles, such as `SOLUSDT 57.38 ▼ −1.12% Unnamed` (TradingView) and
// `57.29 Trade SOL/USDT Spot | ...` (Binance).
const NUMBER = "\\d[\\d.,\\u00a0\\u202f]*";

/** A price as a number, with a point or a comma as the decimal mark; null when it is not one. */
export function parsePrice(text: string): number | null {
  let s = text.replace(/[\s\u00a0\u202f]/g, "").replace(/[.,]+$/, "");
  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma >= 0 && dot >= 0)
    s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (comma >= 0) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, "");
  const n = Number(s);
  return s !== "" && Number.isFinite(n) && n > 0 ? n : null;
}

/** The ticker a TradingView chart title starts with. */
export function titleTicker(title: string): string | null {
  return new RegExp(`^([A-Z0-9._!]{2,30}) ${NUMBER}`).exec(title.trim())?.[1] ?? null;
}

export function titlePrice(title: string): number | null {
  const t = title.trim();
  const m =
    new RegExp(`^[A-Z0-9._!]{2,30} (${NUMBER})(?= )`).exec(t) ??
    new RegExp(`^[$€£]?(${NUMBER})(?=\\s|\\|)`).exec(t);
  return m ? parsePrice(m[1]!) : null;
}
