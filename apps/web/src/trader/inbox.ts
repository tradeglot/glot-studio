// Inbox of the Trader: what needs the
// person and what was done for them. Kept in this browser under `glot.inbox.v1`, newest first,
// at most 500. Producers: gate blocks, fills, closes and stop or target hits from the paper
// journal, price alerts (C10), connection problems and the automation stop switch from TradeGlot
// ID. No DOM and no clock of its own; nothing here acts on an account.
import type { JournalEntry } from "@glot-studio/paper";

export const INBOX_KEY = "glot.inbox.v1";
export const INBOX_MAX = 500;

export type InboxKind = "approve" | "blocked" | "alert" | "connection" | "done";

/** What the row's button does: the view turns it into a place to go. */
export type InboxAction =
  | { kind: "view"; to: "market" | "auto" | "portfolio" }
  | { kind: "chart"; value: string }
  | { kind: "guide" };

export interface InboxItem {
  id: string;
  at: number;
  kind: InboxKind;
  /** Plain text (journal lines are English from the paper package). */
  text?: string;
  /** Message key and variables, for items this app words itself. */
  key?: string;
  vars?: Record<string, string | number>;
  action?: InboxAction;
  read: boolean;
  /** Same `dedupe` twice adds one item. */
  dedupe?: string;
}

export type NewItem = Omit<InboxItem, "id" | "read">;

/** Kinds that wait for the person until read. */
const NEEDS: ReadonlySet<InboxKind> = new Set(["approve", "blocked", "alert", "connection"]);

export const needsYou = (i: InboxItem): boolean => NEEDS.has(i.kind) && !i.read;

export type InboxTab = "needs" | "done" | "all";

export function filterTab(items: readonly InboxItem[], tab: InboxTab): InboxItem[] {
  if (tab === "all") return [...items];
  return items.filter((i) => (tab === "needs" ? needsYou(i) : !needsYou(i)));
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KINDS: ReadonlySet<string> = new Set(["approve", "blocked", "alert", "connection", "done"]);

const isItem = (x: unknown): x is InboxItem => {
  const i = x as InboxItem;
  return (
    Boolean(i) &&
    typeof i.id === "string" &&
    typeof i.at === "number" &&
    KINDS.has(i.kind) &&
    (typeof i.text === "string" || typeof i.key === "string")
  );
};

/** The inbox item a journal line makes, or null for lines that need no notice. */
export function fromJournal(e: JournalEntry): NewItem | null {
  const base = { at: e.at, text: e.text, dedupe: `journal:${e.id}` };
  if (e.kind === "blocked")
    return { ...base, kind: "blocked", action: { kind: "view", to: "market" } };
  if (e.kind === "fill" || e.kind === "close")
    return { ...base, kind: "done", action: { kind: "view", to: "portfolio" } };
  return null;
}

interface Venue {
  venue?: unknown;
  name?: unknown;
  connected?: unknown;
  status?: unknown;
  expiresAt?: unknown;
}

/**
 * Connection problems in a `/account/connections` answer: a connected venue whose `status` is
 * set and not "ok", or whose access ran out (`expiresAt` in the past).
 */
export function connectionProblems(body: unknown, now: number): NewItem[] {
  const venues = (body as { venues?: Venue[] } | null)?.venues;
  if (!Array.isArray(venues)) return [];
  const out: NewItem[] = [];
  for (const v of venues) {
    if (v.connected !== true || typeof v.venue !== "string") continue;
    const name = typeof v.name === "string" ? v.name : v.venue;
    const bad = typeof v.status === "string" && v.status !== "ok";
    const expired = typeof v.expiresAt === "number" && v.expiresAt > 0 && v.expiresAt < now;
    if (!bad && !expired) continue;
    const why = bad ? String(v.status) : "expired";
    out.push({
      at: now,
      kind: "connection",
      key: expired && !bad ? "trader.inbox.text.connExpired" : "trader.inbox.text.connProblem",
      vars: { name, status: why },
      action: { kind: "guide" },
      dedupe: `conn:${v.venue}:${why}`,
    });
  }
  return out;
}

/** The item for a stopped automation switch (`/account/automation`), or null while running. */
export function automationStopped(body: unknown, now: number): NewItem | null {
  const b = body as { stopped?: unknown; since?: unknown; reason?: unknown } | null;
  if (b?.stopped !== true) return null;
  const since = typeof b.since === "number" ? b.since : now;
  const reason = typeof b.reason === "string" && b.reason ? b.reason : "";
  return {
    at: since,
    kind: "blocked",
    key: reason ? "trader.inbox.text.autoStoppedWhy" : "trader.inbox.text.autoStopped",
    vars: { reason },
    action: { kind: "view", to: "auto" },
    dedupe: `auto:${since}`,
  };
}

export class Inbox {
  private items: InboxItem[];
  /** Highest journal id already turned into items. */
  private journalSeen: number;
  private readonly subs = new Set<() => void>();
  private seq = 0;

  constructor(private readonly storage: StorageLike | null) {
    const loaded = this.load();
    this.items = loaded.items;
    this.journalSeen = loaded.journalSeen;
  }

  list(): readonly InboxItem[] {
    return this.items;
  }

  /** Unread "Needs you" items: the bell's number. */
  count(): number {
    return this.items.filter(needsYou).length;
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** Adds an item unless one with the same `dedupe` exists; returns it, or null when skipped. */
  add(n: NewItem): InboxItem | null {
    if (n.dedupe && this.items.some((i) => i.dedupe === n.dedupe)) return null;
    const item: InboxItem = {
      ...n,
      id: `${n.at.toString(36)}-${(this.seq++).toString(36)}`,
      read: false,
    };
    this.items = [item, ...this.items].sort((a, b) => b.at - a.at).slice(0, INBOX_MAX);
    this.save();
    return item;
  }

  /**
   * New journal lines since the last call become items. The first call on a fresh inbox only
   * remembers where the journal is, so old history does not flood it.
   */
  syncJournal(entries: readonly JournalEntry[]): void {
    const top = entries.reduce((m, e) => Math.max(m, e.id), 0);
    if (this.journalSeen < 0) {
      this.journalSeen = top;
      this.save();
      return;
    }
    if (top < this.journalSeen) this.journalSeen = 0; // the paper account was reset
    const fresh = entries.filter((e) => e.id > this.journalSeen);
    if (!fresh.length) return;
    this.journalSeen = top;
    for (const e of fresh) {
      const n = fromJournal(e);
      if (n) this.add(n);
    }
    this.save();
  }

  markRead(id: string): void {
    const i = this.items.find((x) => x.id === id);
    if (!i || i.read) return;
    i.read = true;
    this.save();
  }

  /** Marks the item added with `dedupe` read (a proposal decided elsewhere). */
  resolve(dedupe: string): void {
    const i = this.items.find((x) => x.dedupe === dedupe);
    if (i && !i.read) this.markRead(i.id);
  }

  markAllRead(): void {
    if (!this.items.some((i) => !i.read)) return;
    for (const i of this.items) i.read = true;
    this.save();
  }

  private load(): { items: InboxItem[]; journalSeen: number } {
    try {
      const raw = JSON.parse(this.storage?.getItem(INBOX_KEY) ?? "null") as {
        items?: unknown;
        journalSeen?: unknown;
      } | null;
      const items = Array.isArray(raw?.items) ? raw.items.filter(isItem) : [];
      items.sort((a, b) => b.at - a.at);
      const seen = typeof raw?.journalSeen === "number" ? raw.journalSeen : -1;
      return { items: items.slice(0, INBOX_MAX), journalSeen: seen };
    } catch {
      return { items: [], journalSeen: -1 };
    }
  }

  private save(): void {
    try {
      const body = { items: this.items, journalSeen: this.journalSeen };
      this.storage?.setItem(INBOX_KEY, JSON.stringify(body));
    } catch {
      // storage full or blocked: the inbox lives on for this visit
    }
    for (const fn of this.subs) fn();
  }
}
