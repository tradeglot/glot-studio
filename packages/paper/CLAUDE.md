# @glot-studio/paper

Paper trading account for the Trader role. Ported from the phone prototype's paper account, in TypeScript.

- Public entry: `src/index.ts`
- `types.ts`: `Draft`, `Position`, `Pending`, `Closed`, `JournalEntry`, `Rules`, `Quote`, defaults (10,000 USD; 1% risk, stop required, 1 lot, 3% daily loss, 3 open)
- `contracts.ts`: `unitsPerLot` (XAU 100, XAG 5,000, `*USDT` 1, six-letter FX 100,000, else view-only)
- `gate.ts`: `checkDraft`, the one gate every draft passes (a tap, the assistant, the AI analytics partner, a bot); pure, no clock. Lines in order: risk, stop, dayLoss, lots, openCount, target, pendingPrice; each has a `key`, a `reason` code and `values` numbers, so the UI writes the words (`trader.gate.*`). `checkProtect` for moving a position's stop and target
- `account.ts`: `PaperAccount` (place, onQuote, close with partial lots, closeAll, cancel, modify, equity, subscribe); market BUY at ask, SELL at bid, `basis: "reference"` when only `last` exists; the clock is passed in
- `journal.ts`: `Journal`, append only: no update or delete method exists; blocked drafts are journaled too
- `store.ts`: `loadAccount` / `saveAccount` under `glot.paper.v1`; other versions start fresh and keep the old blob under `glot.paper.old`
- Rules: no network, no venue or broker path, no `Date.now`; prices are numbers here, decimal strings at the UI edge; journal text is English (the UI shows its own copy)
- Test: `pnpm --filter @glot-studio/paper test`
- Depends on: nothing. Used by: apps/extension (`unitsPerLot`), apps/web (`src/trader/paper-session.ts`, the ticket and positions panel).
