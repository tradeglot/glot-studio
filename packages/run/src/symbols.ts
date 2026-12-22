// Price files of other symbols for `data.series("TVC:DXY", H1)` (Pine `request.security` on
// another symbol). Every other `.csv` in the project is imported as a dataset whose symbol comes
// from its file name; the engine passes each dataset on a symbol other than the chart's to the
// program, matching the exact symbol or, failing that, the ticker after the last `:`.
import type { EngineClient } from "@glot-studio/engine-client";

/** Trailing name parts that are a timeframe, a date or a copy number, not the ticker. */
const NOT_TICKER = /^(\d+|[mhdw]\d+|mn\d*|\d+[smhdw])$/i;

/**
 * Symbol for a price file name: `data/tvc_dxy_60.csv` → `TVC:DXY`, `data/dxy.csv` → `DXY`,
 * `data/xauusd_m15_202401020000_202412312300.csv` → `XAUUSD`.
 */
export function symbolFromFile(path: string): string {
  const base = (path.split("/").pop() ?? path).replace(/\.(csv|txt)$/i, "");
  const parts = base.split(/[_\s,]+/).filter(Boolean);
  while (parts.length > 1 && NOT_TICKER.test(parts[parts.length - 1]!)) parts.pop();
  const [first = base, ...rest] = parts.map((p) => p.toUpperCase());
  return rest.length ? `${first}:${rest.join("_")}` : first;
}

/** Dataset name of another symbol's price file (kept apart from chart and backtest datasets). */
export function symbolDataset(path: string): string {
  return `symbol-${path.replace(/[^\w.-]+/g, "_")}`;
}

const imported = new WeakMap<EngineClient, Set<string>>();

/**
 * Imports each file of `paths` once per engine (the engine reads the file's current content at
 * each run). A file that does not import is skipped: `data.series` on it stays `na`.
 */
export async function importSymbols(engine: EngineClient, paths: Iterable<string>): Promise<void> {
  let done = imported.get(engine);
  if (!done) imported.set(engine, (done = new Set()));
  for (const file of paths) {
    if (done.has(file)) continue;
    try {
      await engine.importData({
        file,
        dataset: symbolDataset(file),
        symbol: symbolFromFile(file),
        profile: { costs: "none" },
      });
      done.add(file);
    } catch {
      // Not a price file the engine reads; the program sees `na` for that symbol.
    }
  }
}
