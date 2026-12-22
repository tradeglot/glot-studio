// Numbers in the international format (4,116.40), whatever the interface language.
export function num(x: number, digits: number, min = digits): string {
  return x
    .toLocaleString("en-US", { minimumFractionDigits: min, maximumFractionDigits: digits })
    .replace("-", "\u2212");
}

/** Decimal places that suit a price when its source does not say. */
export function priceDigits(x: number): number {
  const a = Math.abs(x);
  return a >= 10 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 6 : 8;
}

/** `1:02:09` or `04:31` left. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const rest = `${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  return h ? `${h}:${rest}` : rest;
}

/** A number typed with either decimal mark (1,234.5 or 0,5); NaN when it is not one. */
export function typed(text: string): number {
  const s = text.replace(/\s/g, "");
  if (!s) return NaN;
  const grouped = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(s);
  return Number(grouped ? s.replace(/,/g, "") : s.replace(",", "."));
}
