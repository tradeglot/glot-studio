// Number formats (CLAUDE.md: international format 4,116.40; minus sign U+2212; times with zone).

const MINUS = "−";

function group(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** "1234.5" -> "1,234.50"; keeps the decimals given, at least `minDecimals`. */
export function formatDecimal(value: string | number, minDecimals = 2): string {
  const raw = typeof value === "number" ? value.toFixed(minDecimals) : value.trim();
  const neg = raw.startsWith("-");
  const [i = "0", f = ""] = raw.replace(/^[-+]/, "").split(".");
  const frac = f.padEnd(minDecimals, "0");
  return (neg ? MINUS : "") + group(i) + (frac ? "." + frac : "");
}

export type Direction = "up" | "down" | "flat";

export function direction(value: string | number | null | undefined): Direction {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  return n > 0 ? "up" : n < 0 ? "down" : "flat";
}

/** Signed money with arrow for color-independent direction (brand rule 3): "+1,234.50 USD ▲". */
export function formatSignedMoney(amount: string, currency: string): string {
  const d = direction(amount);
  const body = formatDecimal(amount.replace(/^[-+]/, ""));
  const sign = d === "up" ? "+" : d === "down" ? MINUS : "";
  const arrow = d === "up" ? " ▲" : d === "down" ? " ▼" : "";
  return `${sign}${body} ${currency}${arrow}`;
}

export function formatMoney(amount: string, currency: string): string {
  return `${formatDecimal(amount)} ${currency}`;
}

export function formatPct(ratio: number | null | undefined, decimals = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return formatDecimal((ratio * 100).toFixed(decimals), decimals) + "%";
}

export function formatRatio(v: number | null | undefined, decimals = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return formatDecimal(v.toFixed(decimals), decimals);
}

/** Unix ms to "2024-01-03 14:00 UTC". */
export function formatTime(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(ms);
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

/** Price as given by the engine (already at its precision), grouped. */
export function formatPrice(p: string | null | undefined): string {
  if (p === null || p === undefined || p === "") return "—";
  const decimals = p.split(".")[1]?.length ?? 0;
  return formatDecimal(p, decimals);
}
