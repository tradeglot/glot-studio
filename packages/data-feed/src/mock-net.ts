// Scripted Binance-shaped network for end-to-end tests (`?feed=mock`): synthetic bars, not
// market data, and never used outside tests.
import type { Net, SocketLike } from "./types";

const MIN = 60_000;

function price(i: number): string {
  return (100 + Math.sin(i / 7) * 3 + (i % 5) * 0.1).toFixed(2);
}

function kline(t: number): [number, string, string, string, string, string] {
  const i = t / MIN;
  const o = price(i - 1);
  const c = price(i);
  const hi = (Math.max(+o, +c) + 0.3).toFixed(2);
  const lo = (Math.min(+o, +c) - 0.3).toFixed(2);
  return [t, o, hi, lo, c, "10"];
}

export function mockNet(now: () => number = () => Date.now(), everyMs = 400): Net {
  return {
    async fetch(url) {
      const json = url.includes("exchangeInfo")
        ? {
            symbols: [
              {
                symbol: /symbol=(\w+)/.exec(url)?.[1] ?? "BTCUSDT",
                status: "TRADING",
                quoteAsset: "USDT",
                filters: [{ filterType: "PRICE_FILTER", tickSize: "0.01" }],
              },
            ],
          }
        : Array.from({ length: 300 }, (_, k) => kline((Math.floor(now() / MIN) - 299 + k) * MIN));
      return { ok: true, status: 200, json: async () => json };
    },
    socket() {
      const s: SocketLike = {
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        send: () => undefined,
        close: () => clearInterval(timer),
      };
      let n = 0;
      const timer = setInterval(() => {
        if (n++ === 0) s.onopen?.({});
        const t = Math.floor(now() / MIN) * MIN;
        const [, o, h, l, c, v] = kline(t);
        const bump = (n % 10) / 100;
        s.onmessage?.({
          data: JSON.stringify({
            e: "kline",
            k: { t, o, h, l, c: (+c + bump).toFixed(2), v, x: false },
          }),
        });
      }, everyMs);
      return s;
    },
  };
}
