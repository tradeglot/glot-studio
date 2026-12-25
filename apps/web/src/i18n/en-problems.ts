// Plain words for the code checker's errors and warnings; spread into `en`.
export const enProblems = {
  "problems.error": "Error",
  "problems.warning": "Warning",
  "problems.errors.head": "Errors ({n}): fix these before the program can run",
  "problems.warnings.head": "Warnings ({n}): not errors, the program still runs",
  "problems.warnings.note":
    "Suggestions to make the program more reliable. You can leave them as they are.",
  "problems.error.hover": "Error, the program cannot run until it is fixed",
  "problems.warning.hover": "Warning, not an error: the program still runs",
  "problems.fix": "How to fix: {fix}",
  "problems.points": "{fix} (+{n} points)",
  "problems.GLT-W0301":
    "`lots(...)` buys the same fixed volume on every account, so the size does not adjust to the balance, and brokers do not all define a lot the same way.",
  "problems.GLT-W0301.fix":
    "Use `equity_pct(10%)` (10% of the account per order), or `risk_pct(1%)` when the order has a stop `sl`. 10% and 1% are examples.",
  "problems.GLT-W0311":
    "`expiry` is ignored on a market order, because a market order fills at once.",
  "problems.GLT-W0311.fix": "Remove `expiry`, or use a pending order.",
  "problems.GLT-W0601":
    "This `while` loop has no visible stop condition, so it may run until it reaches the step limit.",
  "problems.GLT-W0601.fix": "Add a stop condition, or use `for`.",
  "problems.GLT-W0611":
    "The `high` or `low` given here is not the highest or lowest value of the candle, so the candle can look wrong.",
  "problems.GLT-W0611.fix": "Check the `high` and `low` values.",
  "problems.GLT-W0801":
    "An order condition compares `bar_index` with a fixed number, so the result changes with how much history is loaded.",
  "problems.GLT-W0801.fix": "Compare a difference, such as `bar_index - ...`.",
  "problems.GLT-W0802":
    "This symbol name belongs to one broker, and other brokers may name it differently.",
  "problems.GLT-W0802.fix": "Use the common name that starts with `TG:`.",
  "problems.GLT-W0803":
    "No time zone is given, so trading hours can shift from one broker to another.",
  "problems.GLT-W0803.fix": 'Add `tz`, for example `tz = "America/New_York"`.',
  "problems.GLT-W0804":
    "An order condition reads `account.mode`, so the bot can behave differently in a backtest, on paper and live.",
  "problems.GLT-W0804.fix": "Remove `account.mode` from the condition.",
  "problems.GLT-W0806":
    "This `alert` text looks like an order, but an alert only sends a message and places nothing.",
  "problems.GLT-W0806.fix": "Use `trade.*` to place an order.",
  "problems.GLT-W1101":
    "This bot scores {score}/100 for how easily it moves to another broker or account. The score says nothing about profit or loss.",
  "problems.GLT-W1101.fix": "{fixes}",
  "problems.score.risk_sizing":
    "size orders with `equity_pct(...)` or `risk_pct(...)` instead of `lots(...)`",
  "problems.score.data_driven_sl_tp":
    "set `sl` and `tp` from price data, such as `dist.*(...)`, not a fixed price",
  "problems.score.canonical_symbols": "use symbol names that start with `TG:`",
  "problems.score.explicit_time_zones": "add `tz` wherever hours or dates are read",
  "problems.score.slippage_and_risk_block": "add a `risk { ... }` block with `max_slippage`",
  "problems.score.no_compat": "replace `use compat.*` with Glot's own functions",
};
