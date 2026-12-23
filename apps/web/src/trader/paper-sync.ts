// The paper account kept in TradeGlot ID (K7a) so every device shares one account: the state goes
// to `/api/account/paper` (a blob of at most 64 KB with `version` and `updatedAt`; a write based on
// an older `updatedAt` gets 409 with the stored state) and every journal entry is appended to
// `/api/account/paper/journal`, which keeps it for good. Sync runs after a change (debounced) and
// when the window gets focus. The phone app and the paper bots write the same copy, so changes made
// apart are joined (`mergeAccounts`), never overwritten; journal entries are added, and only an
// unsent line about a close that did not count (the order was already closed there) is left out.
// Signed out, or with ID unreachable, the account stays in this browser and nothing complains.
import { mergeAccounts, uncountedCloses } from "@glot-studio/paper";
import type {
  JournalEntry,
  JournalKind,
  PaperAccount,
  PaperState,
  Source,
  StorageLike,
} from "@glot-studio/paper";
import { AccountError } from "../account/api";
import { sourceOf, wireSource } from "../partner";

export type SyncStatus = "off" | "syncing" | "synced" | "error";

/** Last `updatedAt` seen from ID and the last journal id sent, per browser. */
export const SYNC_KEY = "glot.paper.sync.v1";
/** The state this browser and ID last agreed on, to tell what changed on each side. */
export const BASE_KEY = "glot.paper.sync.base.v1";
export const DEBOUNCE_MS = 1500;
/** ID refuses a state over 64 KB; stay under it with room for the envelope. */
export const MAX_SYNC_BYTES = 60 * 1024;
const BATCH = 100;
/** Tries to save when another device keeps writing first. */
const TRIES = 3;

type Api = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;

export interface SyncDeps {
  api: Api;
  signedIn: () => Promise<boolean>;
  storage: StorageLike | null;
  /** Calls `fn` when the window gets focus or becomes visible again. */
  onFocus: (fn: () => void) => void;
  /** Keep the rules in use when another device's state arrives (they come from ID). */
  keepRules: () => boolean;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

const bytes = (s: string) => new TextEncoder().encode(s).length;

/** The state to send: the journal and history cut to their newest entries to fit; null if it never fits. */
export function syncBlob(state: PaperState): PaperState | null {
  const cut = <T>(list: T[], n: number | null): T[] =>
    n === null ? list : n === 0 ? [] : list.slice(-n);
  const steps: [number | null, number | null][] = [
    [null, null],
    [200, 1000],
    [50, 200],
    [0, 50],
  ];
  for (const [j, h] of steps) {
    const blob = { ...state, journal: cut(state.journal, j), history: cut(state.history, h) };
    if (bytes(JSON.stringify(blob)) <= MAX_SYNC_BYTES) return blob;
  }
  return null;
}

/** An entry in the shape ID's journal accepts (no client-only facts). */
export function wireEntry(e: JournalEntry) {
  return {
    at: Math.round(e.at),
    kind: e.kind,
    source: wireSource(e.source),
    ...(e.symbol ? { symbol: e.symbol } : {}),
    text: [...e.text].slice(0, 300).join(""),
    ref: e.ref,
  };
}

const SOURCES: readonly Source[] = ["me", "assistant", "partner", "bot"];
const KINDS: readonly JournalKind[] = [
  "fill",
  "pending",
  "blocked",
  "close",
  "modify",
  "cancel",
  "rules",
  "reset",
];

/** Entries of ID's journal answer this Studio can show; anything else is left out. */
export function entriesFromId(body: unknown): JournalEntry[] {
  const list = (body as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(list)) return [];
  const out: JournalEntry[] = [];
  for (const raw of list) {
    const e = raw as Record<string, unknown>;
    if (typeof e.id !== "number" || typeof e.at !== "number" || typeof e.text !== "string")
      continue;
    const source = sourceOf(e.source);
    if (!SOURCES.includes(source as Source) || !KINDS.includes(e.kind as JournalKind)) continue;
    out.push({
      id: e.id,
      at: e.at,
      kind: e.kind as JournalKind,
      source: source as Source,
      text: e.text,
      ...(typeof e.symbol === "string" ? { symbol: e.symbol } : {}),
      ref: typeof e.ref === "number" ? e.ref : null,
    });
  }
  return out;
}

interface Saved {
  base: number | null;
  posted: number;
}

/** ID's copy and when it was written. */
interface Remote {
  state: PaperState | null;
  updatedAt: number | null;
}

/** The account without its journal and rules (rules have their own route), keys in one order. */
const comparable = (s: PaperState) =>
  JSON.stringify({ ...s, journal: [], rules: null, peak: 0 }, (_k, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );

/** True for the same orders, results and balance; a peak that rose under 0.1% can wait. */
const same = (a: PaperState, b: PaperState) =>
  comparable(a) === comparable(b) && (a.peak ?? 0) <= (b.peak ?? 0) * 1.001;

/** True when `a` has a journal line written after the last one of `b`. */
const hasNew = (a: PaperState, b: PaperState) =>
  (a.journal.at(-1)?.at ?? 0) > (b.journal.at(-1)?.at ?? 0);

export class PaperSync {
  status: SyncStatus = "off";
  /** When the last sync finished. */
  at: number | null = null;
  private saved: Saved;
  private base: PaperState | null;
  private applying = false;
  private timer: unknown = null;
  private queue: Promise<void> = Promise.resolve();
  private readonly subs = new Set<() => void>();
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (id: unknown) => void;

  constructor(
    private readonly account: PaperAccount,
    private readonly deps: SyncDeps,
  ) {
    this.now = deps.now ?? (() => Date.now());
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((id) => clearTimeout(id as number));
    this.saved = this.read();
    this.base = this.readBase();
  }

  /** Signed in: first sync, then on every change and focus. Signed out: stays "off". */
  async start(): Promise<void> {
    let signedIn = false;
    try {
      signedIn = await this.deps.signedIn();
    } catch {
      signedIn = false;
    }
    if (!signedIn) return;
    this.account.subscribe(() => {
      if (!this.applying) this.schedule();
    });
    this.deps.onFocus(() => void this.sync());
    await this.sync();
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** Sends new journal entries, then joins ID's copy with this one and saves what ID lacks. */
  sync(): Promise<void> {
    this.queue = this.queue.then(() => this.run()).catch(() => undefined);
    return this.queue;
  }

  private schedule(): void {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = this.setTimer(() => {
      this.timer = null;
      void this.sync();
    }, DEBOUNCE_MS);
  }

  private async run(): Promise<void> {
    this.set("syncing");
    try {
      // The account is read first: it tells which closes made here on an old copy do not count.
      const remote = await this.deps.api<Remote>("account/paper");
      const without = this.uncounted(remote.state);
      await this.post(this.unsent(without));
      await this.join(remote, without);
      this.at = this.now();
      this.set("synced");
    } catch (e) {
      // Signed out meanwhile: back to this browser only, quietly.
      this.set(e instanceof AccountError && e.status === 401 ? "off" : "error");
    }
  }

  private async join(first: Remote, without: Set<number>): Promise<void> {
    let remote = first;
    for (let i = 0; i < TRIES; i++) {
      // Nothing waits between reading the account and taking the joined one, so no order is missed.
      const mine = this.account.state();
      const joined = mergeAccounts(this.baseFor(remote, mine), mine, remote.state, this.now());
      for (const id of this.uncounted(remote.state)) without.add(id);
      const unsent = this.unsent(without);
      if (!same(joined, mine)) this.take(joined, without);
      const now = this.account.state();
      if (remote.state && same(now, remote.state) && !hasNew(now, remote.state)) {
        this.agree(remote.state, remote.updatedAt);
      } else {
        const blob = syncBlob(now);
        if (!blob) throw new Error("too_large");
        // What was taken is agreed on now; without this, a lost answer would add it again.
        if (remote.state) this.agree(remote.state, remote.updatedAt);
        const next = await this.push(blob, remote.updatedAt);
        if (next) {
          remote = next;
          continue;
        }
      }
      return this.post(unsent);
    }
    throw new Error("stale");
  }

  /** The agreed copy; browsers that synced before it was kept still know when they last did. */
  private baseFor(remote: Remote, mine: PaperState): PaperState | null {
    if (this.base || this.saved.base === null) return this.base;
    return remote.updatedAt === this.saved.base ? remote.state : mine;
  }

  private take(state: PaperState, without: Set<number>): void {
    this.applying = true;
    try {
      this.account.restore(state, this.deps.keepRules(), without);
    } finally {
      this.applying = false;
    }
    without.clear(); // those lines are gone, and a later one may get their number
    const last = this.account.journal().at(-1)?.id ?? 0;
    this.write({ ...this.saved, posted: Math.max(this.saved.posted, last) });
  }

  /** Saves; returns ID's newer copy when another device wrote first. */
  private async push(state: PaperState, base: number | null): Promise<Remote | null> {
    try {
      const r = await this.deps.api<{ updatedAt: number }>("account/paper", {
        method: "PUT",
        body: { state, baseUpdatedAt: base },
      });
      this.agree(state, r.updatedAt);
      return null;
    } catch (e) {
      if (!(e instanceof AccountError && e.status === 409)) throw e;
      return e.body as unknown as Remote;
    }
  }

  private agree(state: PaperState, updatedAt: number | null): void {
    this.base = { ...state, journal: [] };
    this.write({ ...this.saved, base: updatedAt });
    try {
      this.deps.storage?.setItem(BASE_KEY, JSON.stringify(this.base));
    } catch {
      // kept for this visit only
    }
  }

  private readBase(): PaperState | null {
    try {
      return JSON.parse(this.deps.storage?.getItem(BASE_KEY) ?? "null") as PaperState | null;
    } catch {
      return null;
    }
  }

  private unsent(without: ReadonlySet<number>): JournalEntry[] {
    return this.account.journal().filter((e) => e.id > this.saved.posted && !without.has(e.id));
  }

  /** Unsent lines about closes the account already had, by their number here. */
  private uncounted(theirs: PaperState | null): Set<number> {
    const twice = uncountedCloses(this.account.state(), theirs);
    const about = (e: JournalEntry) =>
      e.kind === "close" &&
      twice.some((h) => h.id === e.ref && h.exit === e.price && h.lots === e.lots);
    const lines = this.account.journal().filter((e) => e.id > this.saved.posted && about(e));
    return new Set(lines.map((e) => e.id));
  }

  private async post(fresh: JournalEntry[]): Promise<void> {
    for (let i = 0; i < fresh.length; i += BATCH) {
      const batch = fresh.slice(i, i + BATCH);
      try {
        await this.deps.api("account/paper/journal", {
          method: "POST",
          body: { entries: batch.map(wireEntry) },
        });
      } catch (e) {
        // A batch ID refuses as malformed is skipped, so it cannot hold up the ones after it.
        if (!(e instanceof AccountError && e.status === 400)) throw e;
      }
      this.write({ ...this.saved, posted: Math.max(this.saved.posted, batch.at(-1)!.id) });
    }
  }

  private set(status: SyncStatus): void {
    this.status = status;
    for (const fn of this.subs) fn();
  }

  private read(): Saved {
    try {
      const raw = JSON.parse(this.deps.storage?.getItem(SYNC_KEY) ?? "{}") as Partial<Saved>;
      return {
        base: typeof raw.base === "number" ? raw.base : null,
        posted: typeof raw.posted === "number" ? raw.posted : 0,
      };
    } catch {
      return { base: null, posted: 0 };
    }
  }

  private write(next: Saved): void {
    this.saved = next;
    try {
      this.deps.storage?.setItem(SYNC_KEY, JSON.stringify(next));
    } catch {
      // not remembered: the next visit sends the journal again from the start of what is unsent
    }
  }
}
