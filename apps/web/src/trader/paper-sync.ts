// The paper account kept in TradeGlot ID (K7a) so every device shares one account: the state goes
// to `/api/account/paper` (a blob of at most 64 KB with `version` and `updatedAt`; a write based on
// an older `updatedAt` gets 409 with the stored state) and every journal entry is appended to
// `/api/account/paper/journal`, which keeps it for good. Sync runs after a change (debounced) and
// when the window gets focus. Last writer wins: local changes not yet saved go over a newer copy;
// with none, the newer copy replaces the local state (its journal entries are added, none go).
// Signed out, or with ID unreachable, the account stays in this browser and nothing complains.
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
export const DEBOUNCE_MS = 1500;
/** ID refuses a state over 64 KB; stay under it with room for the envelope. */
export const MAX_SYNC_BYTES = 60 * 1024;
const BATCH = 100;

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

export class PaperSync {
  status: SyncStatus = "off";
  /** When the last sync finished. */
  at: number | null = null;
  private saved: Saved;
  private dirty = false;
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
      if (this.applying) return;
      this.dirty = true;
      this.schedule();
    });
    this.deps.onFocus(() => void this.sync());
    await this.sync();
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** Sends new journal entries, then reads ID's copy and saves or takes the state. */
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
      await this.flushJournal();
      const remote = await this.deps.api<{ state: PaperState | null; updatedAt: number | null }>(
        "account/paper",
      );
      const newer = remote.updatedAt !== null && remote.updatedAt !== this.saved.base;
      if (remote.state && newer && !this.dirty) this.take(remote.state, remote.updatedAt!);
      else if (this.dirty || remote.state === null || newer) await this.push(remote.updatedAt);
      this.at = this.now();
      this.set("synced");
    } catch (e) {
      // Signed out meanwhile: back to this browser only, quietly.
      this.set(e instanceof AccountError && e.status === 401 ? "off" : "error");
    }
  }

  private take(state: PaperState, updatedAt: number): void {
    this.applying = true;
    try {
      this.account.restore(state, this.deps.keepRules());
    } finally {
      this.applying = false;
    }
    const last = this.account.journal().at(-1)?.id ?? 0;
    this.write({ base: updatedAt, posted: Math.max(this.saved.posted, last) });
    this.dirty = false;
  }

  private async push(base: number | null, retry = true): Promise<void> {
    const state = syncBlob(this.account.state());
    if (!state) throw new Error("too_large");
    this.dirty = false;
    try {
      const r = await this.deps.api<{ updatedAt: number }>("account/paper", {
        method: "PUT",
        body: { state, baseUpdatedAt: base },
      });
      this.write({ ...this.saved, base: r.updatedAt });
    } catch (e) {
      const stale = e instanceof AccountError && e.status === 409;
      const at = stale ? (e.body.updatedAt as number | null) : null;
      if (stale && retry && typeof at === "number") return this.push(at, false);
      this.dirty = true;
      throw e;
    }
  }

  private async flushJournal(): Promise<void> {
    const fresh = this.account.journal().filter((e) => e.id > this.saved.posted);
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
      this.write({ ...this.saved, posted: batch.at(-1)!.id });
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
