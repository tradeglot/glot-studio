import type { TradeMark } from "@glot-studio/chart";
import type { GlotReport } from "../backtest/report";

/** Backtest trades as chart marks. */
export function tradeMarks(r: GlotReport): TradeMark[] {
  return r.trades.map((tr) => ({
    side: tr.side,
    entryTime: tr.entry_time,
    entryPrice: Number(tr.entry_price),
    exitTime: tr.exit_time,
    exitPrice: Number(tr.exit_price),
  }));
}
