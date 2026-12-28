# @glot-studio/extension

TradeGlot Lens: a Chrome side panel (Manifest V3) beside TradingView, Binance, Bybit and OKX. What it does and how to build it: `README.md`.

- `public/manifest.json`: permissions, optional sites, content security policy; `public/_locales/`: name and description
- `src/sites.ts`: the pair, timeframe and price from a tab's address and title (`readPage`); `title.ts` prices in titles; `pair.ts` tickers to pairs. A new site: an entry in `SITES`, an optional host in the manifest, cases in `test/sites.test.ts` with a real address and title
- `src/market.ts`: price source of a pair, the catalog, the Studio link; `risk.ts` position size (rounded down)
- `src/indicators.ts`: samples (`src/indicators/*.glot`, from glot-examples, MIT) and `Runner` over the engine; `engine.ts` the background's engine
- `src/alerts.ts`, `check-alerts.ts`: alert shapes and one check (pure, tested with a scripted feed); `background.ts` timer, notifications and the only writer of the alert list; `messages.ts` panel to background
- `src/signals.ts`: the partner's answers, pair matching and which signals are new to a watch (pure); `hub/sign-in.ts` OAuth and the only holder of the tokens; `hub/client.ts` read-only hub calls; `signal-worker.ts` the background's timer, notifications and the only writer of `account` and `watches`. The partner's id and name come from `/api/config`: name none here
- `src/storage.ts`: what `chrome.storage.local` keeps; `format.ts` numbers; `i18n.ts`, `i18n/en.ts`, `i18n/vi.ts` (same keys)
- `src/panel/`: `main.ts` (tabs, sheets with Back), `model.ts` (state, live feed, indicator runs), `tab.ts` (the tab beside the panel), `header.ts`, `chart-view.ts`, `add-view.ts`, `risk-view.ts`, `alerts-view.ts`, `signals-view.ts`, `settings-view.ts`, `dom.ts`, `panel.css`
- `scripts/package.mjs`: checks and zips `dist/lens`; `e2e/lens.ts`: the unpacked extension with scripted sites and prices

Rules:

- No content scripts and no code in the page: Lens reads a tab's address and title only. It never fills a form, sends an order or reads a trading account. The TradeGlot sign-in asks for `market:read` only; never widen it.
- Everything runs from the package (Chrome forbids remote code). The engine file is copied in at build time and never committed.
- A new permission or host needs a reason in `README.md`, since people see it when they install.
- Test: `pnpm --filter @glot-studio/extension test` (with `GLOT_ENGINE_WASM=<file>` also the samples on the real engine), then `e2e`.
- Depends on: chart, data-feed, engine-client, engine-mock, paper, run. Used by: nothing.
