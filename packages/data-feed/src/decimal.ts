// Decimal strings without floats: venues send `"51846.92000000"`; Glot keeps `"51846.92"`.

/** Drops trailing zeros after the point (and the point itself): `"1.2300"` → `"1.23"`. */
export function trimDecimal(s: string): string {
  const t = s.trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) throw new Error(`not a decimal: ${s}`);
  return t.includes(".") ? t.replace(/0+$/, "").replace(/\.$/, "") : t;
}

/** Decimal places of a tick size: `"0.01000000"` → 2, `"1"` → 0. */
export function scaleOf(tickSize: string): number {
  const t = trimDecimal(tickSize);
  const dot = t.indexOf(".");
  return dot < 0 ? 0 : t.length - dot - 1;
}

/**
 * A JSON number from a venue that sends prices as numbers, written with `scale` places then
 * trimmed. The venue's own value has at most `scale` places, so rounding here is exact.
 */
export function numberToDecimal(n: number, scale: number): string {
  if (!Number.isFinite(n)) throw new Error(`not a finite number: ${n}`);
  return trimDecimal(n.toFixed(Math.min(20, Math.max(0, scale))));
}

/** Compares two non-negative or negative decimal strings exactly: -1, 0 or 1. */
export function compareDecimal(a: string, b: string): number {
  const split = (s: string) => {
    const t = trimDecimal(s);
    const neg = t.startsWith("-");
    const [i = "0", f = ""] = (neg ? t.slice(1) : t).split(".");
    return { neg: neg && t !== "-0", i: i.replace(/^0+(?=\d)/, ""), f };
  };
  const x = split(a);
  const y = split(b);
  if (x.neg !== y.neg) return x.neg ? -1 : 1;
  const sign = x.neg ? -1 : 1;
  if (x.i.length !== y.i.length) return (x.i.length < y.i.length ? -1 : 1) * sign;
  const n = Math.max(x.f.length, y.f.length);
  const xs = x.i + x.f.padEnd(n, "0");
  const ys = y.i + y.f.padEnd(n, "0");
  return xs === ys ? 0 : (xs < ys ? -1 : 1) * sign;
}
