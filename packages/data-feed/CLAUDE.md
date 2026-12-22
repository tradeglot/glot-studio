# @glot-studio/data-feed

Read-only market-data adapters for live charts . TypeScript binding of the adapter contract (`describe`, `resolve`, `history`, `subscribe`); planned to move to `@tradeglot/engine-protocol-client` (§8), so keep the shapes in step with that document.

- Public entry: `src/index.ts`
- `types.ts`: the contract, `FeedError` codes, `Net` (fetch and WebSocket, injectable for tests); no order, account or credential operation exists, by design
- `binance.ts`: Binance public market data (`data-api.binance.vision` REST klines, `data-stream.binance.vision` kline stream); `kraken.ts`: Kraken REST `OHLC` history and WebSocket v2 `ohlc` (a bar closes when the next one starts; JSON numbers written as decimals at the pair's scale)
- `tradeglot.ts`: `TradeGlotAdapter`, the TradeGlot reference price from TradeGlot's feed relay at `/api/feed` on the Studio's origin: `tradeglotSymbols`, `tradeglotCatalog` (also `directHidden`: public exchange markets the relay admin hid from the picker), history, a WebSocket of M1 bars folded here into the chosen timeframe, composite quality on `StatusEvent.quality`
- `live-feed.ts`: `LiveFeed`: history then stream, status states (`connecting`, `live`, `stale`, `offline`, `gap`), refills gaps and reconnects with backoff through `history` (never invents bars), keeps at most 2,000 bars; `barsToCsv` for the engine
- `markets.ts`: the markets the Studio offers live (keep `LIVE_MARKETS` ids in step with the relay's `DIRECT_MARKETS`, which the relay admin hides from); `decimal.ts`: prices stay decimal strings (`trimDecimal`, `scaleOf`, `compareDecimal`)
- Rules: venue feeds are called from the viewer's browser only, never through a TradeGlot server (`redistribute: false`); only the reference price comes from TradeGlot, and only for venues the relay has cleared; prices never pass through floats except for drawing; adding a source = one adapter file + recorded-shape tests in `test/`; paid or keyed providers need the owner's approval first
- Not yet: tick streams and the shared bar builder (engine), Engine Protocol `feed/*`, user-key providers, MT5 terminal feed
- Test: `pnpm --filter @glot-studio/data-feed test` (no network: recorded shapes and fakes)
- Depends on: nothing. Used by: apps/web, apps/extension.
