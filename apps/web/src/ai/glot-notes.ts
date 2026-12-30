// A short Glot reference for the system prompt. Glot is new, so models guess from Pine or Python
// without it. Keep it short, it is sent with every turn. After a grammar change run `glot check` on
// the example again.

/** A whole strategy; checked with `glot check` and a backtest when it was written. */
export const GLOT_EXAMPLE = `glot 0.3

/// Trades the EMA cross; buys only near the recent low. An example, not advice.
strategy "EMA cross" (overlay = true, fill = pine, account = netting)

input fastLen = 9 (title = "Fast EMA", min = 1)
input slowLen = 21 (title = "Slow EMA", min = 2)

let fast = ta.ema(close, fastLen)
let slow = ta.ema(close, slowLen)
let atr = ta.atr(14)
let low20 = ta.lowest(low, 20)
let nearLow = close - low20 <= atr * 2
let up = fast crosses_over slow
let down = fast crosses_under slow

if up and nearLow and position.size == 0 {
    trade.buy(size = risk_pct(1%), sl = dist.price(atr * 2), tp = dist.price(atr * 4), id = "L", reason = "cross_up")
}
if down and position.size == 0 {
    trade.sell(size = risk_pct(1%), sl = dist.price(atr * 2), tp = dist.price(atr * 4), id = "S", reason = "cross_down")
}
if down and position.side == buy { trade.close("L", reason = "cross_back") }
if up and position.side == sell { trade.close("S", reason = "cross_back") }

plot(fast, "fast", color = color.up)
plot(slow, "slow", color = color.down)
`;

export const GLOT_NOTES = `Glot is not Pine Script or Python. An example that compiles:
\`\`\`glot
${GLOT_EXAMPLE}\`\`\`
Glot rules:
- ta.* calls go at the top level, never inside if, loops, or the right side of and/or; plot only at the top level.
- Units are checked: price minus price is a distance, and price plus or minus a distance (such as atr * 2) is a price. price * number is not a distance: compare \`close - level <= atr * k\` instead of \`close <= level + close * pct\`.
- Percentages carry the % sign: \`risk_pct(1%)\`, \`input risk = 1%\` then \`risk_pct(risk)\`. A plain 1.0 means 100% of equity: never pass one.
- Account limits go in one block right after the strategy line, and the engine keeps them; never count losses with var or mut: \`risk { max_daily_loss = 3%  max_drawdown = 10%  kill_switch = { action: block_new, resume: next_day } }\`, one setting per line. Also max_weekly_loss, max_consecutive_losses, max_trades_per_day; action close_all also closes open orders.
- let is recomputed each bar; var keeps state across bars (\`var n = 0\`, no type name); mut may change within the bar. close[1] is the previous bar.
- Another timeframe: \`let h1 = data.series(symbol, H1)\` then \`ta.ema(h1.close, 50)\`. Another symbol: \`data.series("TG:IX:DXY", M5)\`; a backtest needs a CSV file of that symbol in the project, so tell the user when it is missing. There is no request.security.`;
