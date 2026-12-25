// Starter files for a new browser project. Glot grammar 0.3.

export const STARTER_FILES: Record<string, string> = {
  "src/ema-cross.glot": `glot 0.3

// Two moving averages and where they cross.
indicator "EMA cross" (overlay = true)

input fast = 9
input slow = 21

let f = ta.ema(close, fast)
let s = ta.ema(close, slow)

plot(f, "fast")
plot(s, "slow")
`,
  "src/sma-cross-strategy.glot": `glot 0.3

// Buys when the fast average crosses over the slow one; closes on the cross back.
strategy "SMA cross" (overlay = true, fill = pine, account = netting)

input fast = 10
input slow = 30

let f = ta.sma(close, fast)
let s = ta.sma(close, slow)

if f crosses_over s and position.size == 0 {
    trade.buy(size = equity_pct(50%), id = "L", reason = "sma_cross_up")
}
if f crosses_under s and position.side == buy {
    trade.close("L", reason = "sma_cross_down")
}

plot(f, "fast")
plot(s, "slow")
`,
};

/** New-file templates (design §4.6.2 Explorer: indicator, strategy, expert, library). */
export const FILE_TEMPLATES = {
  indicator: `glot 0.3

// An indicator draws on the chart. Change the inputs, then watch the chart update.
indicator "My indicator" (overlay = true)

input length = 20

let basis = ta.sma(close, length)
plot(basis, "basis")
`,
  strategy: `glot 0.3

// A strategy places simulated orders; run a backtest to see its report.
strategy "My strategy" (overlay = true, fill = pine, account = netting)

input fast = 10
input slow = 30

let f = ta.ema(close, fast)
let s = ta.ema(close, slow)

if f crosses_over s and position.size == 0 {
    trade.buy(size = equity_pct(10%), id = "long", reason = "fast crosses over slow")
}
if f crosses_under s and position.side == buy {
    trade.close("long", reason = "fast crosses under slow")
}

plot(f, "fast")
plot(s, "slow")

test "trades on a trending market" {
    let r = run(fixture.trend_up(2_000, seed = 1))
    expect(r.errors.count == 0)
    expect(all(t in r.trades where t.exit_time >= t.entry_time))
}
`,
  expert: `glot 0.3

// An expert reacts to events, MT5 style. on_bar runs once per closed bar.
expert "My expert" (fill = mt5, account = hedging)

input length = 14
input level = 30

on_bar {
    let r = ta.rsi(close, length)
    if r < level and position.size == 0 {
        trade.buy(size = equity_pct(10%), id = "rsi", reason = "RSI below level")
    }
    if r > 100 - level and position.size > 0 {
        trade.close("rsi", reason = "RSI above opposite level")
    }
}
`,
  library: `glot 0.3

// A library holds functions other files can use.
library "My library"

export fn mid(a: float, b: float) -> float {
    return (a + b) / 2
}
`,
} as const;

export type TemplateKind = keyof typeof FILE_TEMPLATES;
