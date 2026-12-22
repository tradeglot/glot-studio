// CSV files of the Portfolio section (C19 history, C20 journal). Plain decimal strings without
// thousands separators, times in UTC ISO, so spreadsheets read them as numbers.
import type { Closed, JournalEntry } from "@glot-studio/paper";

/** One CSV field: quoted when it holds a comma, a quote or a line break. */
export function csvField(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const line = (cells: (string | number | null | undefined)[]) => cells.map(csvField).join(",");
const iso = (ms: number) => new Date(ms).toISOString();
const dec = (n: number | null | undefined, places: number) =>
  n === null || n === undefined || !Number.isFinite(n) ? "" : n.toFixed(places);

/** Closed trades: time UTC ISO, symbol, side, lots, entry, exit, pnl, source, ref. */
export function historyCsv(rows: readonly Closed[], scale: (symbol: string) => number): string {
  const head = line(["time", "symbol", "side", "lots", "entry", "exit", "pnl", "source", "ref"]);
  const body = rows.map((c) => {
    const s = scale(c.symbol);
    return line([
      iso(c.closedAt),
      c.symbol,
      c.side,
      dec(c.lots, 2),
      dec(c.entry, s),
      dec(c.exit, s),
      dec(c.pnl, 2),
      c.source,
      c.id,
    ]);
  });
  return [head, ...body].join("\r\n") + "\r\n";
}

/** Journal entries: time, source, kind, symbol, side, lots, price, pnl, blocked by, ref, text. */
export function journalCsv(rows: readonly JournalEntry[]): string {
  const head = line([
    "time",
    "source",
    "kind",
    "symbol",
    "side",
    "lots",
    "price",
    "pnl",
    "blocked_by",
    "ref",
    "text",
  ]);
  const body = rows.map((j) =>
    line([
      iso(j.at),
      j.source,
      j.kind,
      j.symbol,
      j.side,
      dec(j.lots, 2),
      j.price === undefined ? "" : String(j.price),
      dec(j.pnl, 2),
      j.block,
      j.ref,
      j.text,
    ]),
  );
  return [head, ...body].join("\r\n") + "\r\n";
}

/** Saves `text` as a file through a temporary link. */
export function downloadCsv(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
