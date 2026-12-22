// What the panel is looking at: the page's pair (or one picked by hand), its price feed and the
// indicators running on it. Views read it and are told when something changed.
import { LiveFeed, FeedError, type Timeframe } from "@glot-studio/data-feed";
import { EngineClient, InProcessTransport, WorkerTransport } from "@glot-studio/engine-client";
import EngineWorker from "@glot-studio/engine-client/worker?worker";
import { createMockEngine } from "@glot-studio/engine-mock";
import { ENGINE_FILE } from "../engine";
import { Runner, codeOf, type IndicatorRun } from "../indicators";
import { adapterFor, loadCatalog, marketFor, marketId, type Catalog, type Market } from "../market";
import { pairLabel, type Pair } from "../pair";
import type { PageMarket } from "../sites";
import { save, type Saved, type SavedIndicator } from "../storage";
import type { PageView } from "./tab";

/** What changed: `view` redraws everything, `price` only what follows the running bar. */
export type Change = "view" | "price" | "indicators";

export type Outcome = { run: IndicatorRun } | { error: string } | "waiting";

const BARS = 500;
/** The running bar re-runs the indicators at most this often. */
const RERUN_MS = 4000;

export class Model {
  page: PageView = null;
  /** Set while the person looks at a pair other than the page's. */
  manual: Pair | null = null;
  market: Market | null = null;
  feed: LiveFeed | null = null;
  feedError: { reason: string; unknown: boolean } | null = null;
  engineError: string | null = null;
  readonly results = new Map<string, Outcome>();
  catalog: Catalog = { reference: new Set(), studio: new Set() };

  private listeners: ((c: Change) => void)[] = [];
  private runner: Promise<Runner> | null = null;
  private lastRun = 0;
  private running = false;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pageKey = "";
  private ready = false;

  constructor(readonly saved: Saved) {}

  onChange(l: (c: Change) => void): void {
    this.listeners.push(l);
  }

  async start(): Promise<void> {
    this.catalog = await loadCatalog();
    this.ready = true;
    this.follow();
  }

  /** The pair on screen, from the page or picked by hand. */
  get pair(): Pair | null {
    return this.manual ?? this.page?.market ?? this.rememberedPick() ?? null;
  }

  get label(): string {
    return this.market?.label ?? (this.pair ? pairLabel(this.pair) : "");
  }

  /** The page's own reading, only while it is what the panel shows. */
  get pageMarket(): PageMarket | null {
    return this.manual ? null : (this.page?.market ?? null);
  }

  get lastPrice(): number | null {
    const bar = this.feed?.bars.at(-1);
    return bar ? Number(bar.close) : null;
  }

  get digits(): number | null {
    return this.feed?.symbol?.priceScale ?? null;
  }

  setPage(p: PageView): void {
    this.page = p;
    const m = p?.market;
    const key = m ? `${p.host}|${pairLabel(m)}|${m.perp}|${m.timeframe}` : `${p?.host}|`;
    if (key === this.pageKey) return this.emit("price"); // only the price in the title moved
    this.pageKey = key;
    this.manual = null;
    if (m?.timeframe) this.saved.timeframe = m.timeframe;
    this.follow();
  }

  pick(p: Pair | null): void {
    this.manual = p;
    if (p) {
      this.saved.lastPair = p;
      // A page with no pair of its own keeps the person's choice for next time.
      if (this.page && !this.page.market) this.saved.picks[this.page.host] = p;
      void save({ lastPair: p, picks: this.saved.picks });
    }
    this.follow();
  }

  setTimeframe(tf: Timeframe): void {
    this.saved.timeframe = tf;
    void save({ timeframe: tf });
    this.connect();
  }

  retry(): void {
    this.connect();
  }

  setIndicators(list: SavedIndicator[]): void {
    this.saved.indicators = list;
    for (const id of [...this.results.keys()])
      if (!list.some((i) => i.id === id && i.on)) this.results.delete(id);
    void save({ indicators: list });
    this.emit("indicators");
    this.rerun(0);
  }

  async checkCode(source: string) {
    return (await this.engine()).check(source);
  }

  private rememberedPick(): Pair | null {
    if (this.page?.market) return null;
    return (this.page && this.saved.picks[this.page.host]) ?? this.saved.lastPair;
  }

  private follow(): void {
    if (!this.ready) return;
    const next = this.pair ? marketFor(this.pair, this.catalog) : null;
    const same = next && this.market && marketId(next) === marketId(this.market);
    this.market = next;
    if (same && this.feed?.timeframe === this.saved.timeframe) this.emit("view");
    else this.connect();
  }

  private connect(): void {
    this.feed?.stop();
    this.feed = null;
    this.feedError = null;
    this.results.clear();
    if (this.market) {
      const feed = new LiveFeed(adapterFor(this.market), this.market.query, this.saved.timeframe, {
        historyBars: BARS,
        maxBars: BARS,
        staleMs: 60_000,
      });
      this.feed = feed;
      feed.onChange((c) => {
        if (feed !== this.feed) return;
        this.emit("price");
        this.rerun(c.newBar || c.reset ? 0 : RERUN_MS);
      });
      feed.onStatus(() => feed === this.feed && this.emit("price"));
      feed.start().catch((e) => {
        if (feed !== this.feed) return;
        this.feedError = {
          reason: e instanceof Error ? e.message : String(e),
          unknown: e instanceof FeedError && e.code === "symbol_unknown",
        };
        this.emit("view");
      });
    }
    this.emit("view");
  }

  /** Runs the indicators that are on, soon: at once for a new bar, else at a calm pace. */
  private rerun(pace: number): void {
    clearTimeout(this.timer);
    const wait = Math.max(0, this.lastRun + pace - Date.now());
    this.timer = setTimeout(() => void this.runAll(), wait);
  }

  private async runAll(): Promise<void> {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        await this.runOnce();
      } while (this.again);
    } finally {
      this.running = false;
      this.lastRun = Date.now();
    }
  }

  private async runOnce(): Promise<void> {
    const feed = this.feed;
    if (!feed?.bars.length || !this.market) return;
    const bars = [...feed.bars];
    const symbol = this.market.label;
    let runner: Runner;
    try {
      runner = await this.engine();
    } catch {
      return this.emit("indicators");
    }
    for (const i of this.saved.indicators.filter((x) => x.on)) {
      const source = codeOf(i);
      if (source === null) continue;
      if (!this.results.has(i.id)) this.results.set(i.id, "waiting");
      let outcome: Outcome;
      try {
        const run = await runner.run(source, symbol, bars);
        outcome = run.error ? { error: run.error } : { run };
      } catch (e) {
        outcome = { error: e instanceof Error ? e.message : String(e) };
      }
      if (feed !== this.feed) return;
      if (this.saved.indicators.some((x) => x.id === i.id && x.on)) this.results.set(i.id, outcome);
    }
    this.emit("indicators");
  }

  private engine(): Promise<Runner> {
    this.runner ??= startEngine().then(
      (r) => {
        this.engineError = null;
        return r;
      },
      (e) => {
        this.runner = null;
        this.engineError = e instanceof Error ? e.message : String(e);
        throw e;
      },
    );
    return this.runner;
  }

  private emit(c: Change): void {
    for (const l of this.listeners) l(c);
  }
}

async function startEngine(): Promise<Runner> {
  if (__LENS_MOCK__)
    return Runner.open(new EngineClient(new InProcessTransport(createMockEngine()), "user"));
  const worker = new EngineWorker();
  const transport = new WorkerTransport(worker);
  const failed = new Promise<never>((_, reject) =>
    transport.onFatal((reason) => reject(new Error(reason))),
  );
  worker.postMessage({ wasmUrl: chrome.runtime.getURL(ENGINE_FILE) });
  return Promise.race([Runner.open(new EngineClient(transport, "user")), failed]);
}
