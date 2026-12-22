// The parts of a glot-report 1.0 document the Studio reads. Unknown fields are kept and ignored.

export interface Money {
  amount: string;
  currency: string;
}

export interface SegmentMetrics {
  from: number;
  to: number;
  trades: number;
  netProfit: Money;
  grossProfit: Money;
  grossLoss: Money;
  profitFactor: number | null;
  winRate: number | null;
  expectancyMoney: Money;
  maxDrawdown: Money;
  maxDrawdownPct: number;
  sharpe: number | null;
  sortino: number | null;
  longestLosingStreak: number;
  avgHoldingBars: number | null;
}

export interface ReportTrade {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  qty: string;
  entry_price: string;
  exit_price: string;
  entry_time: number;
  exit_time: number;
  sl?: string | null;
  tp?: string | null;
  pnl: Money;
  pnl_r: number | null;
  commission: Money;
  bars_held: number;
  exit_cause: string;
  reason?: string | null;
  exit_reason?: string | null;
}

export interface GlotReport {
  schema: string;
  runContract: {
    packageHash: string;
    compilerVersion: string;
    inputsHash: string;
    datasetHash: string;
    seed: number;
  };
  program: {
    name: string;
    kind: string;
    fill: string;
    account: string;
    inputs: Record<string, unknown>;
  };
  data: {
    dataset: string;
    symbol: string;
    timeframe: string;
    from: number;
    to: number;
    license: string;
  };
  costs: { included: boolean; commission: string; spread: string; slippage: string; swap: string };
  split: { mode: string; inSamplePct: number; outOfSamplePct: number; gapBars: number };
  trials: number;
  segments: { inSample: SegmentMetrics; outOfSample: SegmentMetrics; full: SegmentMetrics };
  warnings: { code: string; message: string }[] | string[];
  trades: ReportTrade[];
  listable: boolean;
  listableMissing: string[];
  generatedBy: { engineVersion: string; at: number };
}
