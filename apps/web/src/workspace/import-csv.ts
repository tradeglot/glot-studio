// Normalizes price files people already have into the engine's CSV (`time,open,high,low,close,
// volume`, time in Unix milliseconds, increasing). Accepts TradingView "Export chart data"
// (time in Unix seconds or ISO dates) and MetaTrader 5 history exports (<DATE> <TIME> columns,
// tab separated).

export interface NormalizedBars {
  csv: string;
  bars: number;
}

const COLS = ["open", "high", "low", "close"] as const;

export function normalizeBars(text: string): NormalizedBars {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (lines.length < 2) throw new Error("the file has no price rows");
  const sep = lines[0]!.includes("\t") ? "\t" : lines[0]!.includes(";") ? ";" : ",";
  const header = split(lines[0]!, sep).map((c) => c.toLowerCase().replace(/[<>"]/g, "").trim());
  const at = (name: string) => header.indexOf(name);
  const idx = Object.fromEntries(COLS.map((c) => [c, at(c)])) as Record<
    (typeof COLS)[number],
    number
  >;
  const missing = COLS.filter((c) => idx[c] < 0);
  if (missing.length) throw new Error(`missing column(s): ${missing.join(", ")}`);
  const vol = ["volume", "tickvol", "vol"].map(at).find((i) => i >= 0) ?? -1;
  // MT5 has separate <DATE> and <TIME> columns; others have one time column.
  const dateAndClock = at("date") >= 0 && at("time") >= 0;
  const timeAt = dateAndClock
    ? at("date")
    : (["time", "date", "datetime", "timestamp"].map(at).find((i) => i >= 0) ?? -1);
  const clockAt = dateAndClock ? at("time") : -1;
  if (timeAt < 0) throw new Error("missing a time or date column");

  const out = ["time,open,high,low,close,volume"];
  let prev = -Infinity;
  for (let n = 1; n < lines.length; n++) {
    const cells = split(lines[n]!, sep);
    const raw = clockAt >= 0 ? `${cells[timeAt]} ${cells[clockAt]}` : cells[timeAt]!;
    const time = toMillis(raw);
    if (time === null) throw new Error(`row ${n + 1}: cannot read the time "${raw}"`);
    if (time <= prev) continue; // duplicate or out-of-order rows are dropped
    const nums = COLS.map((c) => Number(cells[idx[c]]));
    if (nums.some((v) => !Number.isFinite(v))) throw new Error(`row ${n + 1}: bad price`);
    const v = vol >= 0 ? Number(cells[vol]) : 0;
    out.push([time, ...nums, Number.isFinite(v) ? v : 0].join(","));
    prev = time;
  }
  if (out.length < 2) throw new Error("the file has no price rows");
  return { csv: out.join("\n") + "\n", bars: out.length - 1 };
}

function split(line: string, sep: string): string[] {
  return line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
}

/** Unix seconds or milliseconds, ISO dates, or MT5 `2024.01.02 13:00` (all taken as UTC). */
export function toMillis(raw: string): number | null {
  const s = raw.trim();
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Math.round(n < 1e11 ? n * 1000 : n);
  }
  const m = /^(\d{4})[.\-/](\d{2})[.\-/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (m) {
    const [, y, mo, d, hh = "0", mm = "0", ss = "0"] = m;
    const zone = /(Z|[+-]\d{2}:?\d{2})$/.exec(s)?.[1];
    const iso = `${y}-${mo}-${d}T${hh.padStart(2, "0")}:${mm}:${ss.padStart(2, "0")}${zone ?? "Z"}`;
    const t = Date.parse(iso);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

/** `BINANCE_BTCUSDT, 60.csv` → `data/binance_btcusdt_60.csv`, unique among `taken`. */
export function dataName(file: string, taken: Iterable<string>): string {
  const base =
    file
      .replace(/\.(csv|txt)$/i, "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "prices";
  const used = new Set(taken);
  let name = `data/${base}.csv`;
  for (let n = 2; used.has(name); n++) name = `data/${base}_${n}.csv`;
  return name;
}
