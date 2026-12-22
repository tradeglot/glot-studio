import type { DataAdapter, FeedBar } from "@glot-studio/data-feed";
import type { RecordedPlot } from "@glot-studio/run";
import { describe, expect, it } from "vitest";
import { minutesBack, type Alert, type PriceAlert, type SignalAlert } from "../src/alerts";
import { checkAlerts, type CheckDeps } from "../src/check-alerts";
import type { IndicatorRun } from "../src/indicators";

const MIN = 60_000;
const T0 = 1_797_940_800_000; // on the hour
const market = {
  source: "binance",
  query: "BTCUSDT",
  base: "BTC",
  quote: "USDT",
  label: "BTC/USDT",
} as const;
const bar = (time: number, low: number, high: number, close: number): FeedBar => ({
  time,
  open: String(close),
  high: String(high),
  low: String(low),
  close: String(close),
  volume: "1",
});
const price = (p: Partial<PriceAlert> = {}): PriceAlert => ({
  kind: "price",
  id: "p",
  market,
  on: true,
  since: T0 + 30_000,
  firedAt: null,
  problem: null,
  level: 105,
  side: "above",
  ...p,
});
const signal = (p: Partial<SignalAlert> = {}): SignalAlert => ({
  kind: "signal",
  id: "s",
  market,
  on: true,
  since: T0,
  firedAt: null,
  problem: null,
  timeframe: "M5",
  title: "EMA cross",
  source: "code",
  signal: "cross up",
  lastBar: null,
  ...p,
});

function setup(bars: FeedBar[], now: number, on: (bar: number) => boolean = () => false) {
  const reads: string[] = [];
  let runs = 0;
  const adapter = {
    resolve: async () => ({ symbol: "x" }),
    history: async (_s: unknown, tf: string, req: { countBack?: number }) => {
      reads.push(`${tf}:${req.countBack}`);
      return { bars, noData: false };
    },
  } as unknown as DataAdapter;
  const deps: CheckDeps = {
    now: () => now,
    adapter: () => adapter,
    run: async (_source, _symbol, seen) => {
      runs++;
      const plot = {
        name: "cross up",
        kind: "shape",
        values: seen.map((_, i) => (on(i) ? 1 : 0)),
        colors: [],
      } as unknown as RecordedPlot;
      return { plots: [plot], error: null } as unknown as IndicatorRun;
    },
  };
  return { check: (a: Alert[]) => checkAlerts(a, deps), reads, runs: () => runs };
}

describe("price alerts", () => {
  it("fires once on a spike between two checks", async () => {
    const bars = [
      bar(T0, 99, 101, 100),
      bar(T0 + MIN, 99, 106, 100),
      bar(T0 + 2 * MIN, 99, 101, 100),
    ];
    const s = setup(bars, T0 + 2 * MIN + 5000);
    const r = await s.check([price()]);
    expect(r.fired.map((f) => f.bar.time)).toEqual([T0 + MIN]);
    expect(r.alerts[0]).toMatchObject({ on: false, firedAt: T0 + 2 * MIN + 5000 });
    expect((await s.check(r.alerts)).fired).toEqual([]);
  });

  it("ignores a high from before the alert in the same minute", async () => {
    const s = setup([bar(T0, 99, 106, 100)], T0 + 40_000);
    expect((await s.check([price()])).fired).toEqual([]);
    const now = setup([bar(T0, 99, 106, 105.5)], T0 + 40_000);
    expect((await now.check([price()])).fired).toHaveLength(1);
  });

  it("ignores bars that ended before the alert", async () => {
    const s = setup([bar(T0 - MIN, 90, 120, 100), bar(T0, 99, 101, 100)], T0 + 40_000);
    expect((await s.check([price()])).fired).toEqual([]);
  });

  it("watches the other side too, with one read for a market", async () => {
    const s = setup([bar(T0 + MIN, 94, 101, 100)], T0 + 90_000);
    const r = await s.check([price(), price({ id: "q", level: 95, side: "below" })]);
    expect(r.fired.map((f) => f.alert.id)).toEqual(["q"]);
    expect(s.reads).toEqual(["M1:2"]);
  });

  it("asks for enough minutes after a sleep, up to the source's limit", () => {
    expect(minutesBack(T0, T0 + 10 * MIN)).toBe(11);
    expect(minutesBack(T0, T0 + 5000 * MIN)).toBe(1000);
  });
});

describe("signal alerts", () => {
  const bars = [0, 1, 2, 3].map((k) => bar(T0 + k * 5 * MIN, 99, 101, 100));

  it("notes the last closed bar first, and does not report old signals", async () => {
    const s = setup(bars, T0 + 17 * MIN, () => true);
    const r = await s.check([signal()]);
    expect(r.fired).toEqual([]);
    expect(r.alerts[0]).toMatchObject({ lastBar: T0 + 10 * MIN });
    expect(s.runs()).toBe(0);
  });

  it("fires when a new bar closes with the signal, and stays on", async () => {
    const s = setup(bars, T0 + 20 * MIN, (i) => i === 3);
    const r = await s.check([signal({ lastBar: T0 + 10 * MIN })]);
    expect(r.fired).toHaveLength(1);
    expect(r.alerts[0]).toMatchObject({ on: true, lastBar: T0 + 15 * MIN });
    expect((await s.check(r.alerts)).fired).toEqual([]);
    expect(s.runs()).toBe(1);
  });

  it("never looks at the running bar", async () => {
    const s = setup(bars, T0 + 19 * MIN, (i) => i === 3);
    expect((await s.check([signal({ lastBar: T0 + 5 * MIN })])).fired).toEqual([]);
  });
});

it("keeps an alert on, with the reason, when its prices do not load", async () => {
  const s = setup([], T0 + MIN);
  const broken: CheckDeps = {
    now: () => T0 + MIN,
    adapter: () =>
      ({ resolve: () => Promise.reject(new Error("offline")) }) as unknown as DataAdapter,
    run: () => Promise.reject(new Error("unused")),
  };
  const r = await checkAlerts([price()], broken);
  expect(r.alerts[0]).toMatchObject({ on: true, problem: "offline" });
  expect((await s.check(r.alerts)).alerts[0]).toMatchObject({ problem: null });
});
