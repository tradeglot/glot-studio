// Runs the Ideas tab: asks for the list every 20 seconds while the tab is open, streams the last price of
// every symbol in it from the same source the ideas were scanned on (the TradeGlot reference price), and
// remembers the ideas the person dropped until they end.
import { WatchFeeds } from "../run/watch-feeds";
import { liveIdea, parseIdeas, type Ideas, type LiveIdea } from "./ideas";

const REFRESH_MS = 20_000;
const DROP_KEY = "glot.ideas.dropped";

export interface IdeaDeps {
  fetchIdeas: () => Promise<unknown>;
  /** The chart value of the reference market of this symbol, or null when it is not served. */
  valueOf: (symbol: string) => string | null;
  /** Side of the partner's signal on this symbol, when it is on screen. */
  partnerSide: (symbol: string) => "BUY" | "SELL" | null;
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  now?: () => number;
}

export class IdeaFeed {
  data: Ideas | null = null;
  failed = false;
  /** Called when the list or a price changed. */
  onChange: () => void = () => undefined;
  private readonly prices = new WatchFeeds();
  private timer: ReturnType<typeof setInterval> | null = null;
  private dropped: Record<string, number>;

  constructor(private readonly deps: IdeaDeps) {
    this.prices.onUpdate = () => this.onChange();
    this.dropped = this.readDropped();
  }

  get now(): number {
    return (this.deps.now ?? Date.now)();
  }

  open(): void {
    if (this.timer) return;
    void this.refresh();
    this.timer = setInterval(() => !document.hidden && void this.refresh(), REFRESH_MS);
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.prices.stopAll();
  }

  async refresh(): Promise<void> {
    const body = await this.deps.fetchIdeas().catch(() => null);
    const data = parseIdeas(body);
    this.failed = data === null;
    // An old list stays: each idea ends by its own time and price.
    if (data) this.data = data;
    if (this.timer && this.data)
      this.prices.sync(this.data.trends.flatMap((s) => this.deps.valueOf(s.symbol) ?? []));
    this.onChange();
  }

  last(symbol: string): number | null {
    const value = this.deps.valueOf(symbol);
    const close = value ? this.prices.bars(value).at(-1)?.close : undefined;
    const n = Number(close);
    return close !== undefined && Number.isFinite(n) ? n : null;
  }

  /** Ideas that stand at the prices now, without the dropped ones. */
  live(): LiveIdea[] {
    const now = this.now;
    return (this.data?.ideas ?? []).flatMap((i) =>
      i.id in this.dropped
        ? []
        : (liveIdea(i, this.last(i.symbol), now, this.deps.partnerSide(i.symbol)) ?? []),
    );
  }

  drop(i: LiveIdea): void {
    this.dropped[i.id] = i.until;
    this.saveDropped();
  }

  restore(id: string): void {
    delete this.dropped[id];
    this.saveDropped();
  }

  private readDropped(): Record<string, number> {
    try {
      const v = JSON.parse(this.deps.storage?.getItem(DROP_KEY) ?? "{}") as Record<string, number>;
      return Object.fromEntries(Object.entries(v).filter(([, until]) => until > this.now));
    } catch {
      return {};
    }
  }

  private saveDropped(): void {
    try {
      this.deps.storage?.setItem(DROP_KEY, JSON.stringify(this.dropped));
    } catch {
      // Storage full or blocked: the drop lasts until the page closes.
    }
    this.onChange();
  }
}
