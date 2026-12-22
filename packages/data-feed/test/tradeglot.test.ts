import { describe, expect, it } from "vitest";
import {
  LiveFeed,
  TradeGlotAdapter,
  compareDecimal,
  tradeglotCatalog,
  tradeglotMarkets,
  type Net,
  type SocketLike,
} from "../src";

const SYMBOLS = {
  sourceId: "tradeglot-ref",
  symbols: [
    {
      symbol: "TG:CR:BTCUSDT",
      priceScale: 2,
      tickSize: "0.01",
      venues: ["binance", "okx", "bybit"],
    },
  ],
};
const M = 60_000;

function relayNet(bars: unknown[]) {
  const sockets: { url: string; s: SocketLike }[] = [];
  const urls: string[] = [];
  const net: Net = {
    async fetch(url) {
      urls.push(url);
      const body = url.includes("/v1/symbols") ? SYMBOLS : { bars };
      return { ok: true, status: 200, json: async () => body };
    },
    socket(url) {
      const s: SocketLike = {
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        send: () => {},
        close: () => {},
      };
      sockets.push({ url, s });
      return s;
    },
  };
  return { net, sockets, urls };
}

const bar = (t: number, o: string, h: string, l: string, c: string) => ({
  time: t,
  open: o,
  high: h,
  low: l,
  close: c,
});
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("compareDecimal", () => {
  it("compares exactly", () => {
    expect(compareDecimal("100.5", "100.50")).toBe(0);
    expect(compareDecimal("99.99", "100")).toBe(-1);
    expect(compareDecimal("-1", "0.5")).toBe(-1);
    expect(compareDecimal("-2", "-1.5")).toBe(-1);
  });
});

describe("TradeGlotAdapter", () => {
  it("is the reference price and resolves only symbols the relay serves", async () => {
    const { net } = relayNet([]);
    const a = new TradeGlotAdapter(net, "/api/feed", "wss://x/api/feed");
    expect(a.describe()).toMatchObject({ sourceId: "tradeglot-ref", priceSource: "reference" });
    expect((await a.resolve("BTCUSDT")).symbol).toBe("TG:CR:BTCUSDT");
    await expect(a.resolve("ETHUSDT")).rejects.toMatchObject({ code: "symbol_unknown" });
  });

  it("streams quality and folds M1 bars into the timeframe on top of the relay's current bar", async () => {
    const { net, sockets, urls } = relayNet([bar(0, "100", "105", "99", "101")]);
    const a = new TradeGlotAdapter(net, "/api/feed", "wss://x/api/feed");
    const sym = await a.resolve("TG:CR:BTCUSDT");
    const got: { close: string; high: string; open: string; time: number }[] = [];
    const states: unknown[] = [];
    a.subscribe(sym, "M5", { onBar: (u) => got.push(u.bar), onStatus: (s) => states.push(s) });
    expect(sockets[0]!.url).toBe("wss://x/api/feed/v1/stream?symbol=TG%3ACR%3ABTCUSDT");
    expect(urls.at(-1)).toContain("tf=M5&count=1");
    const s = sockets[0]!.s;
    s.onmessage?.({
      data: JSON.stringify({ type: "tick", status: "degraded", sources: 2, mid: "101" }),
    });
    expect(states.at(-1)).toEqual({ state: "live", quality: { status: "degraded", sources: 2 } });
    s.onmessage?.({
      data: JSON.stringify({ type: "bar", bar: bar(3 * M, "101", "102", "100.5", "101.5") }),
    });
    await tick();
    expect(got.at(-1)).toMatchObject({ time: 0, open: "100", high: "105", close: "101.5" });
    s.onmessage?.({
      data: JSON.stringify({ type: "bar", bar: bar(5 * M, "101.5", "103", "101", "102") }),
    });
    await tick();
    expect(got.at(-1)).toMatchObject({ time: 5 * M, open: "101.5", high: "103", close: "102" });
  });

  it("keeps the composite quality on the LiveFeed status", async () => {
    const { net, sockets } = relayNet([bar(0, "1", "1", "1", "1")]);
    const feed = new LiveFeed(
      new TradeGlotAdapter(net, "/api/feed", "wss://x/api/feed"),
      "BTCUSDT",
      "M1",
    );
    await feed.start();
    sockets[0]!.s.onmessage?.({ data: JSON.stringify({ type: "tick", status: "ok", sources: 4 }) });
    expect(feed.status.quality).toEqual({ status: "ok", sources: 4 });
    feed.stop();
  });

  it("names picker entries from canonical symbols", () => {
    expect(tradeglotMarkets([{ symbol: "TG:CR:ETHUSD" }])[0]).toMatchObject({
      label: "ETH/USD",
      source: "tradeglot",
    });
    const fx = tradeglotMarkets([
      { symbol: "TG:FX:EURUSD" },
      { symbol: "TG:FX:XAUUSD" },
      { symbol: "TG:FX:US30" },
    ]);
    expect(fx.map((m) => m.label)).toEqual(["EUR/USD", "XAU/USD", "US30"]);
  });
});

describe("relay catalog", () => {
  const net = (body: unknown, ok = true): Net => ({
    fetch: async () => ({ ok, status: ok ? 200 : 503, json: async () => body }),
    socket: () => {
      throw new Error("no sockets");
    },
  });

  it("reads the symbols and the direct markets the admin hid", async () => {
    const c = await tradeglotCatalog(
      "/api/feed",
      net({ ...SYMBOLS, directHidden: ["binance:ETHUSDT", 7] }),
    );
    expect(c.symbols.map((s) => s.symbol)).toEqual(["TG:CR:BTCUSDT"]);
    expect(c.directHidden).toEqual(["binance:ETHUSDT"]);
  });

  it("hides nothing when the relay is older or missing", async () => {
    expect((await tradeglotCatalog("/api/feed", net(SYMBOLS))).directHidden).toEqual([]);
    expect(await tradeglotCatalog("/api/feed", net({}, false))).toEqual({
      symbols: [],
      directHidden: [],
    });
  });
});
