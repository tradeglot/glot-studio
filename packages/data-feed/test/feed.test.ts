import { describe, expect, it } from "vitest";
import {
  BinanceAdapter,
  KrakenAdapter,
  LiveFeed,
  barsToCsv,
  numberToDecimal,
  parseKlineEvent,
  scaleOf,
  trimDecimal,
  type DataAdapter,
  type FeedBar,
  type Net,
  type SocketLike,
  type SubscribeHandlers,
  type SymbolEntry,
} from "../src";

// Recorded shapes of the public endpoints (trimmed), not live calls.
const BINANCE_INFO = {
  symbols: [
    {
      symbol: "BTCUSDT",
      status: "TRADING",
      quoteAsset: "USDT",
      filters: [{ filterType: "PRICE_FILTER", tickSize: "0.01000000" }],
    },
  ],
};
const BINANCE_KLINES = [
  [1796357700000, "51800.00000000", "51900.10000000", "51750.00000000", "51846.92000000", "57.9"],
  [1796357760000, "51846.92000000", "51864.98000000", "51762.00000000", "51830.86000000", "12"],
];
const KRAKEN_PAIRS = {
  error: [],
  result: {
    XXBTZUSD: {
      altname: "XBTUSD",
      wsname: "XBT/USD",
      quote: "ZUSD",
      pair_decimals: 1,
      tick_size: "0.1",
      status: "online",
    },
  },
};
const KRAKEN_OHLC = {
  error: [],
  result: {
    XXBTZUSD: [
      [1796357040, "51945.6", "51945.6", "51841.0", "51856.8", "51880.6", "10.15521594", 243],
      [1796357100, "51868.3", "51930.3", "51839.9", "51907.7", "51877.1", "5.09481204", 168],
    ],
    last: 1796357040,
  },
};

class FakeSocket implements SocketLike {
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  sent: string[] = [];
  send(d: string) {
    this.sent.push(d);
  }
  close() {}
}

function fakeNet(routes: Record<string, unknown>, status = 200) {
  const urls: string[] = [];
  const sockets: { url: string; s: FakeSocket }[] = [];
  const net: Net = {
    async fetch(url) {
      urls.push(url);
      const key = Object.keys(routes).find((k) => url.includes(k));
      return { ok: status < 400, status, json: async () => (key ? routes[key] : {}) };
    },
    socket(url) {
      const s = new FakeSocket();
      sockets.push({ url, s });
      return s;
    },
  };
  return { net, urls, sockets };
}

describe("decimals", () => {
  it("never passes prices through floats", () => {
    expect(trimDecimal("51846.92000000")).toBe("51846.92");
    expect(trimDecimal("100.000")).toBe("100");
    expect(scaleOf("0.01000000")).toBe(2);
    expect(scaleOf("1")).toBe(0);
    expect(numberToDecimal(51615.8, 1)).toBe("51615.8");
    expect(numberToDecimal(3.51763667, 8)).toBe("3.51763667");
  });
});

describe("BinanceAdapter", () => {
  it("is read-only, labeled and not redistributable", () => {
    const d = new BinanceAdapter(fakeNet({}).net).describe();
    expect(d.redistribute).toBe(false);
    expect(d.capabilities).not.toContain("ticks");
  });

  it("resolves to a canonical symbol with the venue's tick size", async () => {
    const s = await new BinanceAdapter(fakeNet({ exchangeInfo: BINANCE_INFO }).net).resolve(
      "btcusdt",
    );
    expect(s).toMatchObject({
      symbol: "TG:CR:BTCUSDT",
      venueSymbol: "BTCUSDT",
      priceScale: 2,
      tickSize: "0.01",
      currency: "USDT",
    });
  });

  it("reads klines as decimal-string bars", async () => {
    const f = fakeNet({ exchangeInfo: BINANCE_INFO, klines: BINANCE_KLINES });
    const a = new BinanceAdapter(f.net);
    const h = await a.history(await a.resolve("BTCUSDT"), "M1", { countBack: 2 });
    expect(f.urls.at(-1)).toContain("interval=1m&limit=2");
    expect(h.bars[0]).toEqual({
      time: 1796357700000,
      open: "51800",
      high: "51900.1",
      low: "51750",
      close: "51846.92",
      volume: "57.9",
    });
  });

  it("maps HTTP refusals to contract errors", async () => {
    await expect(new BinanceAdapter(fakeNet({}, 451).net).resolve("BTCUSDT")).rejects.toMatchObject(
      { code: "license_restricted" },
    );
    await expect(new BinanceAdapter(fakeNet({}, 429).net).resolve("BTCUSDT")).rejects.toMatchObject(
      { code: "rate_limited", retryAfterSeconds: 60 },
    );
  });

  it("parses stream kline events", () => {
    const e = parseKlineEvent(
      JSON.stringify({
        e: "kline",
        k: { t: 60000, o: "1.10", h: "1.20", l: "1.00", c: "1.15", v: "3", x: true },
      }),
    );
    expect(e).toEqual({
      bar: { time: 60000, open: "1.1", high: "1.2", low: "1", close: "1.15", volume: "3" },
      closed: true,
    });
    expect(parseKlineEvent("{}")).toBeNull();
    expect(parseKlineEvent("not json")).toBeNull();
  });
});

describe("KrakenAdapter", () => {
  it("resolves legacy names to WebSocket v2 names", async () => {
    const s = await new KrakenAdapter(fakeNet({ AssetPairs: KRAKEN_PAIRS }).net).resolve("BTCUSD");
    expect(s).toMatchObject({
      symbol: "TG:CR:BTCUSD",
      venueSymbol: "BTC/USD",
      priceScale: 1,
      currency: "USD",
    });
  });

  it("reads OHLC history and closes a bar when the next one starts", async () => {
    const f = fakeNet({ AssetPairs: KRAKEN_PAIRS, OHLC: KRAKEN_OHLC });
    const a = new KrakenAdapter(f.net);
    const sym = await a.resolve("BTCUSD");
    const h = await a.history(sym, "M1", { countBack: 1 });
    expect(f.urls.at(-1)).toContain("pair=XBTUSD&interval=1");
    expect(h.bars).toEqual([
      {
        time: 1796357100000,
        open: "51868.3",
        high: "51930.3",
        low: "51839.9",
        close: "51907.7",
        volume: "5.09481204",
      },
    ]);
    const got: [number, boolean][] = [];
    a.subscribe(sym, "M1", { onBar: (u) => got.push([u.bar.time, u.closed]), onStatus: () => {} });
    const s = f.sockets[0]!.s;
    s.onopen?.({});
    expect(JSON.parse(s.sent[0]!).params).toMatchObject({ channel: "ohlc", symbol: ["BTC/USD"] });
    const msg = (begin: string, close: number) => ({
      data: JSON.stringify({
        channel: "ohlc",
        type: "update",
        data: [
          {
            symbol: "BTC/USD",
            open: 1,
            high: 2,
            low: 0.5,
            close,
            volume: 1,
            interval_begin: begin,
          },
        ],
      }),
    });
    s.onmessage?.(msg("2026-12-04T04:19:00.000000000Z", 1.5));
    s.onmessage?.(msg("2026-12-04T04:20:00.000000000Z", 1.6));
    const t0 = Date.parse("2026-12-04T04:19:00Z");
    expect(got).toEqual([
      [t0, false],
      [t0, true],
      [t0 + 60000, false],
    ]);
  });
});

// LiveFeed over a scripted adapter and manual timers.
function scripted(history: FeedBar[][]) {
  let handlers: SubscribeHandlers | null = null;
  const calls: unknown[] = [];
  const sym: SymbolEntry = {
    symbol: "TG:CR:TEST",
    venueSymbol: "TEST",
    priceBasis: "last",
    priceScale: 2,
    tickSize: "0.01",
    currency: "USD",
    session: "24x7",
    timeZone: "UTC",
  };
  const adapter: DataAdapter = {
    describe: () => new BinanceAdapter().describe(),
    resolve: async () => sym,
    history: async (_s, _tf, req) => {
      calls.push(req);
      return { bars: history.shift() ?? [], noData: false };
    },
    subscribe: (_s, _tf, h) => {
      handlers = h;
      return { close: () => {} };
    },
  };
  return { adapter, calls, h: () => handlers! };
}

const bar = (min: number, close = "1"): FeedBar => ({
  time: min * 60000,
  open: "1",
  high: "1",
  low: "1",
  close,
  volume: "0",
});

function manualTimers() {
  const q: { fn: () => void; ms: number; id: number }[] = [];
  let n = 0;
  return {
    q,
    set: (fn: () => void, ms: number) => (q.push({ fn, ms, id: ++n }), n),
    clear: (id: unknown) => {
      const i = q.findIndex((t) => t.id === id);
      if (i >= 0) q.splice(i, 1);
    },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("LiveFeed", () => {
  it("loads history, updates the running bar and adds new bars", async () => {
    const s = scripted([[bar(1), bar(2)]]);
    const feed = new LiveFeed(s.adapter, "TEST", "M1", { timers: manualTimers() });
    const changes: boolean[] = [];
    feed.onChange((c) => changes.push(c.newBar));
    await feed.start();
    s.h().onBar({ bar: bar(2, "2"), closed: false, seq: 1 });
    s.h().onBar({ bar: bar(3, "3"), closed: false, seq: 2 });
    expect(feed.bars.map((b) => b.close)).toEqual(["1", "2", "3"]);
    expect(changes).toEqual([false, false, true]);
    expect(feed.status.state).toBe("live");
  });

  it("refills a gap from history instead of inventing bars", async () => {
    const s = scripted([
      [bar(1), bar(2)],
      [bar(2, "2b"), bar(3), bar(4)],
    ]);
    const feed = new LiveFeed(s.adapter, "TEST", "M1", { timers: manualTimers() });
    const states: string[] = [];
    feed.onStatus((e) => states.push(e.state));
    await feed.start();
    s.h().onBar({ bar: bar(5, "5"), closed: false, seq: 1 });
    await tick();
    expect(s.calls.at(-1)).toEqual({ from: 120000 });
    expect(feed.bars.map((b) => b.time / 60000)).toEqual([1, 2, 3, 4, 5]);
    expect(feed.bars[1]!.close).toBe("2b");
    expect(states).toContain("gap");
    expect(feed.status.state).toBe("live");
  });

  it("goes stale without updates and reconnects with backoff after a drop", async () => {
    const timers = manualTimers();
    const s = scripted([[bar(1)], [bar(1), bar(2)]]);
    const feed = new LiveFeed(s.adapter, "TEST", "M1", { timers, staleMs: 100 });
    await feed.start();
    s.h().onBar({ bar: bar(1), closed: false, seq: 1 });
    timers.q.find((t) => t.ms === 100)!.fn();
    expect(feed.status.state).toBe("stale");
    s.h().onStatus({ state: "offline", reason: "closed" });
    expect(feed.status.state).toBe("offline");
    const retry = timers.q.find((t) => t.ms === 1000)!;
    retry.fn();
    await tick();
    expect(feed.bars.map((b) => b.time / 60000)).toEqual([1, 2]);
  });
});

describe("barsToCsv", () => {
  it("writes the columns the engine reads", () => {
    expect(barsToCsv([bar(1, "1.5")])).toBe("time,open,high,low,close,volume\n60000,1,1,1,1.5,0\n");
  });
});
