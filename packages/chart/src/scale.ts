// Pure layout math: which bars are visible and how values map to pixels.

export interface Viewport {
  /** Index of the right-most visible bar (may be fractional while panning). */
  end: number;
  /** Pixels per bar. */
  barWidth: number;
}

export function visibleRange(n: number, width: number, v: Viewport): [number, number] {
  const count = Math.ceil(width / v.barWidth) + 1;
  const last = Math.min(n - 1, Math.floor(v.end));
  const first = Math.max(0, last - count + 1);
  return [first, last];
}

/** Bar index to x of the bar's center. */
export function xOf(i: number, width: number, v: Viewport): number {
  return width - (v.end - i + 0.5) * v.barWidth;
}

export function barAt(x: number, width: number, v: Viewport): number {
  return Math.round(v.end + 0.5 - (width - x) / v.barWidth);
}

export function extent(values: Iterable<number | null>, pad = 0.05): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of values) {
    if (x === null || !Number.isFinite(x)) continue;
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  if (lo === Infinity) return [0, 1];
  if (lo === hi) return [lo - 1, hi + 1];
  const p = (hi - lo) * pad;
  return [lo - p, hi + p];
}

/** "Nice" tick step for a range, so labels land on round numbers. */
export function niceStep(range: number, ticks: number): number {
  const raw = range / Math.max(1, ticks);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const nice = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return nice * mag;
}

/** Decimals needed to show a tick step without trailing noise. */
export function decimalsFor(step: number): number {
  return Math.max(0, Math.min(8, -Math.floor(Math.log10(step) + 1e-9)));
}

/** International number format with a fixed number of decimals (4,116.40). */
export function formatNumber(v: number, decimals: number): string {
  const s = Math.abs(v).toFixed(decimals);
  const [i = "0", f] = s.split(".");
  const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (v < 0 ? "−" : "") + g + (f ? "." + f : "");
}
