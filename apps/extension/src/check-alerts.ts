// One pass over the alerts that are on: reads prices, runs signal programs, and says which fired.
import {
  type DataAdapter,
  type FeedBar,
  type SymbolEntry,
  type Timeframe,
} from "@glot-studio/data-feed";
import {
  closedBars,
  levelReached,
  minutesBack,
  nothingNew,
  signalOn,
  type Alert,
  type PriceAlert,
  type SignalAlert,
} from "./alerts";
import type { IndicatorRun } from "./indicators";
import { marketId, type Market } from "./market";

export interface CheckDeps {
  now(): number;
  adapter(m: Market): DataAdapter;
  run(source: string, symbol: string, bars: readonly FeedBar[]): Promise<IndicatorRun>;
}

export interface Fired {
  alert: Alert;
  bar: FeedBar;
}

/** Bars a signal program gets to warm up on. */
const SIGNAL_BARS = 500;

export async function checkAlerts(
  alerts: readonly Alert[],
  deps: CheckDeps,
): Promise<{ alerts: Alert[]; fired: Fired[] }> {
  const fired: Fired[] = [];
  const next = new Map(alerts.map((a) => [a.id, a]));
  const read = reader(deps);
  const attempt = async (a: Alert, work: () => Promise<Alert>) => {
    try {
      next.set(a.id, { ...(await work()), problem: null });
    } catch (e) {
      next.set(a.id, { ...a, problem: e instanceof Error ? e.message : String(e) });
    }
  };

  const active = alerts.filter((a) => a.on);
  const prices = active.filter((a): a is PriceAlert => a.kind === "price");
  // Every alert on one market shares one read, long enough for the oldest of them.
  const oldest = new Map<string, number>();
  for (const a of prices) {
    const id = marketId(a.market);
    oldest.set(id, Math.min(oldest.get(id) ?? Infinity, a.since));
  }
  for (const a of prices)
    await attempt(a, async () => {
      const count = minutesBack(oldest.get(marketId(a.market))!, deps.now());
      const bar = levelReached(a, await read(a.market, "M1", count));
      if (!bar) return a;
      fired.push({ alert: a, bar });
      return { ...a, on: false, firedAt: deps.now() };
    });

  for (const a of active.filter((x): x is SignalAlert => x.kind === "signal")) {
    if (nothingNew(a, deps.now())) continue;
    await attempt(a, () => checkSignal(a, deps, read, fired));
  }
  return { alerts: alerts.map((a) => next.get(a.id)!), fired };
}

async function checkSignal(
  a: SignalAlert,
  deps: CheckDeps,
  read: ReturnType<typeof reader>,
  fired: Fired[],
): Promise<SignalAlert> {
  const bars = closedBars(await read(a.market, a.timeframe, SIGNAL_BARS), a.timeframe, deps.now());
  const last = bars.at(-1);
  if (!last || last.time === a.lastBar) return a;
  // The first look only notes where the chart stands: a signal from before the alert is old news.
  if (a.lastBar === null) return { ...a, lastBar: last.time };
  const run = await deps.run(a.source, a.market.label, bars);
  if (run.error) throw new Error(run.error);
  if (!signalOn(run.plots, a.signal, bars.length - 1)) return { ...a, lastBar: last.time };
  fired.push({ alert: a, bar: last });
  return { ...a, lastBar: last.time, firedAt: deps.now() };
}

/** Reads bars, once per market and timeframe in a pass. */
function reader(deps: CheckDeps) {
  const symbols = new Map<string, Promise<{ adapter: DataAdapter; symbol: SymbolEntry }>>();
  const bars = new Map<string, Promise<FeedBar[]>>();
  return (m: Market, tf: Timeframe, count: number): Promise<FeedBar[]> => {
    const id = marketId(m);
    const key = `${id}|${tf}`;
    if (!symbols.has(id)) {
      const adapter = deps.adapter(m);
      symbols.set(
        id,
        adapter.resolve(m.query).then((symbol) => ({ adapter, symbol })),
      );
    }
    if (!bars.has(key))
      bars.set(
        key,
        symbols
          .get(id)!
          .then(({ adapter, symbol }) => adapter.history(symbol, tf, { countBack: count }))
          .then((h) => h.bars),
      );
    return bars.get(key)!;
  };
}
