// The watch list shared with the phone app (`/api/account/watch`: short symbol names in the person's
// order, and the phone's pins). What was added, removed or reordered here since the last sync is done
// again on ID's list, so changes on both devices stay. Names this Studio has no market for, and those
// past its limit, stay in ID's list untouched. Signed out, the list lives in this browser only.
import { AccountError, type accountApi } from "../account/api";
import type { StorageLike } from "./alerts";

export const WATCH_SYNC_KEY = "glot.watch.sync.v1";
const DEBOUNCE_MS = 1500;
const TRIES = 3;

/** The list on screen (`Watchlist`), as chart values. */
export interface WatchView {
  /** Null while the person never changed it: the defaults are not saved to the account. */
  own(): readonly string[] | null;
  adopt(values: string[]): void;
  onChange: () => void;
}

export interface Market {
  value: string;
  symbol: string;
}

interface Remote {
  symbols: string[] | null;
  pins: string[];
  updatedAt: number | null;
}

/** ID's list and the names shown here when both last agreed. */
interface Agreed {
  list: string[];
  shown: string[];
}

const same = (a: readonly string[], b: readonly string[]) => a.join("|") === b.join("|");

/** `theirs` with what changed from `was.shown` to `mine` done again on it. */
export function joinNames(was: Agreed, mine: readonly string[], theirs: string[]): string[] {
  const kept = theirs.filter((n) => !was.shown.includes(n) || mine.includes(n));
  const added = mine.filter((n) => !was.shown.includes(n) && !kept.includes(n));
  const next = [...kept, ...added];
  if (!same(was.list, theirs)) return next;
  // Only this browser changed it: its order counts; names not shown here keep their places.
  const order = [...mine];
  return next.map((n) => (mine.includes(n) ? (order.shift() ?? n) : n));
}

export class WatchSync {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly view: WatchView,
    private readonly api: typeof accountApi,
    /** Live markets of this Studio, the preferred one of a name first. */
    private readonly markets: () => Market[],
    private readonly storage: StorageLike | null,
    private readonly limit: number,
  ) {}

  /** Signed in: first sync, then after every change. */
  start(): Promise<void> {
    this.view.onChange = () => {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.sync(), DEBOUNCE_MS);
    };
    return this.sync();
  }

  /** One pass; offline or refused, the next one tries again. */
  sync(): Promise<void> {
    this.queue = this.queue.then(() => this.run()).catch(() => undefined);
    return this.queue;
  }

  private async run(): Promise<void> {
    let remote = await this.api<Remote>("account/watch");
    for (let i = 0; i < TRIES; i++) {
      const markets = this.markets();
      const nameOf = new Map(markets.map((m) => [m.value, m.symbol]));
      const own = this.view.own();
      if (!own && !remote.symbols) return;
      const was = this.read();
      // A name whose market is missing right now (its feed is down) was not removed by the person.
      const absent = was.shown.filter((n) => !markets.some((m) => m.symbol === n));
      const mine = [...new Set([...(own ?? []).flatMap((v) => nameOf.get(v) ?? []), ...absent])];
      const theirs = remote.symbols ?? [];
      const next = own ? joinNames(was, mine, theirs) : theirs;
      const seen = [...this.show(next, own ?? [], markets), ...absent];
      const shown = next.filter((n) => seen.includes(n));
      this.write({ list: theirs, shown: shown.filter((n) => theirs.includes(n)) });
      if (remote.symbols && same(next, theirs)) return;
      try {
        await this.api("account/watch", {
          method: "PUT",
          body: {
            symbols: next,
            pins: remote.pins.filter((p) => next.includes(p)),
            baseUpdatedAt: remote.updatedAt,
          },
        });
        this.write({ list: next, shown });
        return;
      } catch (e) {
        if (!(e instanceof AccountError && e.status === 409)) throw e;
        remote = e.body as unknown as Remote;
      }
    }
  }

  /** Puts `names` on screen, keeping the market already picked for a name; returns those shown. */
  private show(names: string[], own: readonly string[], markets: Market[]): string[] {
    const values: string[] = [];
    const shown: string[] = [];
    for (const n of names) {
      const fits = markets.filter((m) => m.symbol === n).map((m) => m.value);
      const picked = own.filter((v) => fits.includes(v));
      const add = picked.length ? picked : fits.slice(0, 1);
      if (!add.length || values.length + add.length > this.limit) continue;
      values.push(...add);
      shown.push(n);
    }
    // A saved market this Studio does not know right now (its feed is down) stays on screen.
    const lost = own.filter((v) => !markets.some((m) => m.value === v));
    const all = [...values, ...lost].slice(0, this.limit);
    if (!same(all, own)) this.view.adopt(all);
    return shown;
  }

  private read(): Agreed {
    try {
      const v = JSON.parse(this.storage?.getItem(WATCH_SYNC_KEY) ?? "null") as Agreed | null;
      if (Array.isArray(v?.list) && Array.isArray(v.shown)) return v;
    } catch {
      // read as never synced: this browser's list is added to ID's
    }
    return { list: [], shown: [] };
  }

  private write(v: Agreed): void {
    try {
      this.storage?.setItem(WATCH_SYNC_KEY, JSON.stringify(v));
    } catch {
      // not remembered: the next sync adds this list again, which changes nothing
    }
  }
}
