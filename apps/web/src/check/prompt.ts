// The request the strategy check sends to the AI panel: turn a plain-words idea (or a pasted
// bot workflow from another app) into one Glot strategy, proposed as a whole file the user
// reviews. The marker lets the scripted test provider recognize the request.
export const CHECK_MARKER = "[strategy-check]";

export interface CheckRequest {
  idea: string;
  path: string;
  symbol: string;
  timeframe: string;
}

export function checkPrompt(r: CheckRequest): string {
  return `${CHECK_MARKER}
Turn the trading idea below into one Glot 0.3 strategy and propose it with write_file at \`${r.path}\` (the file exists and is empty apart from a comment).
It will be backtested on Binance ${r.symbol}, ${r.timeframe} bars, with costs and a 70/30 in-sample/out-of-sample split.
Rules:
- Start with \`glot 0.3\` and a \`strategy "..." (overlay = true, fill = pine, account = netting)\` line.
- Every entry has a stop-loss (\`sl = ...\`) and a rule that closes the position. Size with equity_pct or risk_pct, never lots.
- Put the numbers of the idea in \`input\` lines so they can be tested later. Keep it simple: few rules, few inputs.
- If the idea is a workflow from another app (for example a Binance AI Pro bot), keep its logic and drop what Glot cannot express; list what you dropped in a comment at the top.
- If part of the idea is unclear, choose the plainest reading and say which in a comment.
- Syntax example (entry with risk sizing and a stop, exit by id):
  let atr = ta.atr(14)
  if fast crosses_over slow and position.size == 0 {
      trade.buy(size = risk_pct(1%), sl = dist.price(atr * 2), id = "L", reason = "cross_up")
  }
  if fast crosses_under slow and position.side == buy {
      trade.close("L", reason = "cross_down")
  }
After proposing the file, explain in two or three sentences, in the language of the idea, what the strategy does. Do not run the backtest: the Studio runs it after the user accepts. Never promise profit.

Idea:
"""
${r.idea.trim()}
"""`;
}

/** `strategies/check-ema-cross-rsi.glot` from the first words of the idea. */
export function checkPath(idea: string, taken: Iterable<string>): string {
  const slug =
    idea
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .split("-")
      .filter(Boolean)
      .slice(0, 5)
      .join("-") || "idea";
  const used = new Set(taken);
  let path = `strategies/check-${slug}.glot`;
  for (let i = 2; used.has(path); i++) path = `strategies/check-${slug}-${i}.glot`;
  return path;
}
