# TradeGlot Lens

A Chrome side panel that works beside the chart you already use. In development; it is not in the Chrome Web Store.

- **Follows the page.** Reads the pair and timeframe from the address and title of a TradingView, Binance, Bybit or OKX tab. On any other page, type a pair.
- **Its own chart.** Glot Charts with the TradeGlot reference price where there is one, else Binance's public spot price, and how far that is from the price on the page.
- **Glot indicators.** Eight samples, or your own Glot code. They run on your computer.
- **Position size.** From the account size, the risk you accept and the stop. The numbers are for you to copy.
- **Alerts.** A price level or an indicator's signal on a closed bar, checked about every 30 seconds while Chrome runs.
- **Partner signals.** After you sign in to TradeGlot: the latest buy and sell signals of TradeGlot's signal partner for the pair on the page, with stop, targets and scores, and a Chrome notification when a new one's bar closes.
- **Open in Glot Studio** on the same pair and timeframe.

Lens never places orders, fills in forms, or reads balances, orders, passwords or API keys. Trading can lose money; indicators and alerts are not investment advice.

## Build and install

The indicators need the Glot engine, which is closed software and [not released yet](../../README.md). With the engine file in place:

```bash
pnpm install
pnpm --filter @glot-studio/extension build          # needs apps/web/public/engine/glot_wasm.wasm, or GLOT_ENGINE_WASM=<file>
pnpm --filter @glot-studio/extension run package    # dist/tradeglot-lens-<version>.zip
```

Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick `apps/extension/dist/lens`. Then click the Lens button in the toolbar. Chrome 120 or later.

Without the engine, `VITE_ENGINE=mock` builds `dist/mock`, whose indicator values are not real. Use it only to work on the interface.

## Permissions

| Permission                                    | Why                                                                           |
| --------------------------------------------- | ----------------------------------------------------------------------------- |
| `sidePanel`                                   | The panel itself                                                              |
| `activeTab`                                   | The address and title of the tab where you click the Lens button              |
| TradingView, Binance, Bybit, OKX (each asked) | The same for that site without a click each time; you can stop it in Settings |
| `storage`                                     | Your indicators, alerts, account size and settings, on this computer          |
| `alarms`, `notifications`                     | Checking alerts on a timer and telling you                                    |
| `identity`                                    | The TradeGlot sign-in window, only when you choose to sign in                 |
| `studio-preview.tradeglot.com/api/feed`       | The TradeGlot reference price                                                 |
| `studio-preview.tradeglot.com/api/config`     | Which signal partner TradeGlot works with                                     |

The pair and timeframe go to Binance or TradeGlot to ask for prices. If you sign in for signals, TradeGlot also gets the pairs and timeframes you ask signals for, under your account. Nothing else leaves your computer, and there is no tracking.

Signing in is optional and read only (`market:read`): Lens can read prices and signals, not your balances or orders, and it cannot trade. The sign-in is kept by the background worker in this browser; "Sign out" removes it and ends it at TradeGlot. You can also end it from your TradeGlot account page.

## Limits

- A price alert reads one-minute highs and lows, so it notices a short spike, but up to about 30 seconds later. Alerts stop while Chrome is closed; after a long pause Lens looks back at most 1,000 minutes.
- Signals are checked about once a minute, for up to six pairs and timeframes. After a pause of more than 15 minutes (or one bar, if longer) Lens lists the signals it missed but does not announce them. They are matched to the exact pair: a BTC/USD signal is not shown on BTC/USDT.
- Futures pages show the spot price, and Lens says so.
- Shares, indexes and most currency pairs have no price source yet.
