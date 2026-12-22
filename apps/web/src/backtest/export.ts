// CSV of the trades list (design §4.6.3 "Export").
import type { ReportTrade } from "./report";

const COLUMNS: (keyof ReportTrade)[] = [
  "id",
  "symbol",
  "side",
  "qty",
  "entry_time",
  "entry_price",
  "exit_time",
  "exit_price",
  "sl",
  "tp",
  "bars_held",
  "exit_cause",
  "reason",
  "exit_reason",
];

function cell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function tradesCsv(trades: ReportTrade[]): string {
  const head = [...COLUMNS, "pnl", "currency"].join(",");
  const rows = trades.map((t) =>
    [...COLUMNS.map((c) => cell(t[c])), cell(t.pnl.amount), cell(t.pnl.currency)].join(","),
  );
  return [head, ...rows].join("\n") + "\n";
}
