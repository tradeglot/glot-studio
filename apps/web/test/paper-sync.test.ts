import { PaperAccount, type PaperState } from "@glot-studio/paper";
import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import {
  MAX_SYNC_BYTES,
  PaperSync,
  SYNC_KEY,
  entriesFromId,
  syncBlob,
  wireEntry,
} from "../src/trader/paper-sync";

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

/** A stand-in for TradeGlot ID's paper routes (paper.mjs): 409 on a stale base. */
class FakeId {
  state: PaperState | null = null;
  updatedAt: number | null = null;
  journal: unknown[] = [];
  calls: string[] = [];
  clock = 1000;
  down = false;
  api = async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
    const method = init.method ?? "GET";
    if (this.down) throw new TypeError("offline");
    this.calls.push(`${method} ${path}`);
    const body = init.body as Record<string, unknown>;
    if (path === "account/paper/journal" && method === "POST") {
      this.journal.push(...(body.entries as unknown[]));
      return { added: 1 } as T;
    }
    if (method === "GET") return { state: this.state, updatedAt: this.updatedAt } as T;
    if (this.updatedAt !== null && body.baseUpdatedAt !== this.updatedAt)
      throw new AccountError("stale", 409, { updatedAt: this.updatedAt, state: this.state });
    this.state = structuredClone(body.state as PaperState);
    this.updatedAt = ++this.clock;
    return { updatedAt: this.updatedAt } as T;
  };
}

function setup(id: FakeId, signedIn = true) {
  const t = { now: Date.UTC(2026, 11, 18, 9) };
  const account = new PaperAccount({ clock: () => t.now });
  account.onQuote("XAUUSD", { bid: 2000, ask: 2000, last: 2000, at: 0 });
  const timers: (() => void)[] = [];
  const focus: (() => void)[] = [];
  const storage = new Memory();
  const sync = new PaperSync(account, {
    api: id.api,
    signedIn: async () => signedIn,
    storage,
    onFocus: (fn) => focus.push(fn),
    keepRules: () => false,
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => undefined,
  });
  return { account, sync, timers, focus, storage, t };
}

const order = {
  symbol: "XAUUSD",
  side: "BUY" as const,
  type: "market" as const,
  lots: 0.1,
  sl: 1995,
  source: "me" as const,
};

describe("PaperSync", () => {
  it("signed out: stays off and asks nothing", async () => {
    const id = new FakeId();
    const { sync, account } = setup(id, false);
    await sync.start();
    account.place(order);
    expect(sync.status).toBe("off");
    expect(id.calls).toEqual([]);
  });

  it("saves the state and sends the journal after a change", async () => {
    const id = new FakeId();
    const { sync, account, timers, storage } = setup(id);
    await sync.start();
    expect(id.calls).toEqual(["GET account/paper", "PUT account/paper"]);
    account.place(order);
    expect(timers).toHaveLength(1);
    timers[0]!();
    await sync.sync();
    expect(id.journal).toEqual([
      expect.objectContaining({ kind: "fill", source: "me", symbol: "XAUUSD", ref: 1 }),
    ]);
    expect(Object.keys(id.journal[0] as object).sort()).toEqual(
      ["at", "kind", "ref", "source", "symbol", "text"].sort(),
    );
    expect(id.state?.positions).toHaveLength(1);
    expect(JSON.parse(storage.getItem(SYNC_KEY)!)).toEqual({ base: id.updatedAt, posted: 1 });
    expect(sync.status).toBe("synced");
  });

  it("takes a newer copy from another device when nothing local is unsaved", async () => {
    const id = new FakeId();
    const a = setup(id);
    await a.sync.start();
    const b = setup(id);
    await b.sync.start();
    b.account.place(order);
    await b.sync.sync();
    a.focus[0]!();
    await a.sync.sync();
    expect(a.account.state().positions).toHaveLength(1);
    // The journal entry it took is not sent back.
    a.account.place({ ...order, lots: 0.2 });
    await a.sync.sync();
    expect(id.journal).toHaveLength(2);
  });

  it("orders made on two devices are both kept, and a stop hit on both counts once", async () => {
    const id = new FakeId();
    const a = setup(id);
    await a.sync.start();
    const b = setup(id);
    await b.sync.start();
    b.account.place(order);
    await b.sync.sync();
    a.t.now += 5;
    a.account.place({ ...order, lots: 0.15 });
    await a.sync.sync();
    await b.sync.sync();
    expect(id.state?.positions.map((p) => p.lots).sort()).toEqual([0.1, 0.15]);
    expect(new Set(id.state?.positions.map((p) => p.id)).size).toBe(2);
    for (const d of [a, b])
      d.account.onQuote("XAUUSD", { bid: 1995, ask: 1995, last: 1995, at: 1 });
    await a.sync.sync();
    await b.sync.sync();
    await a.sync.sync();
    for (const d of [a, b]) {
      expect(d.account.state().balance).toBe(9875);
      expect(d.account.state().history).toHaveLength(2);
    }
  });

  it("a close made here on an old copy, after a bot closed the order, is not in the journal", async () => {
    const id = new FakeId();
    const { sync, account, t } = setup(id);
    await sync.start();
    account.place(order);
    await sync.sync();
    // The bot closes it on the server while this tab sleeps.
    const there = structuredClone(id.state!);
    const [p] = there.positions.splice(0);
    const end = { exit: 1995, pnl: -50, closedAt: t.now + 60_000, reason: "stop" as const };
    there.history.push({ ...p!, ...end });
    there.balance = 9950;
    const line = { id: 9, at: end.closedAt, kind: "close" as const, source: "bot" as const };
    there.journal.push({ ...line, text: "Paper close (stop)", symbol: "XAUUSD", ref: p!.id });
    id.state = there;
    id.updatedAt = ++id.clock;
    // The tab wakes hours later with the order still open and closes it too; a new order is real.
    t.now += 3_600_000;
    account.onQuote("XAUUSD", { bid: 1994, ask: 1994, last: 1994, at: t.now });
    account.place({ ...order, lots: 0.02, sl: 1980 });
    await sync.sync();
    const kinds = () => id.journal.map((e) => (e as { kind: string }).kind);
    expect(kinds()).toEqual(["fill", "fill"]);
    expect(account.state().balance).toBe(9950);
    const closes = (list: readonly { kind: string; text: string }[]) =>
      list.filter((e) => e.kind === "close").map((e) => e.text);
    expect(closes(account.journal())).toEqual(["Paper close (stop)"]);
    expect(closes(id.state.journal)).toEqual(["Paper close (stop)"]);
    // A close that counts is still sent, once.
    account.close(account.state().positions[0]!.id);
    await sync.sync();
    await sync.sync();
    expect(kinds()).toEqual(["fill", "fill", "close"]);
  });

  it("keeps what a bot or the phone adds to an order", async () => {
    const id = new FakeId();
    const a = setup(id);
    await a.sync.start();
    a.account.place({ ...order, type: "limit", price: 1998 });
    await a.sync.sync();
    Object.assign(id.state!.pending[0]!, { uid: "phone1" });
    id.updatedAt = ++id.clock;
    await a.sync.sync();
    a.account.onQuote("XAUUSD", { bid: 1998, ask: 1998, last: 1998, at: 1 });
    await a.sync.sync();
    expect(id.state!.pending).toEqual([]);
    expect(id.state!.positions[0]).toMatchObject({ uid: "phone1", entry: 1998 });
    expect(id.state!.positions[0]).not.toHaveProperty("placedAt");
  });

  it("a save whose answer is lost does not double the order", async () => {
    const id = new FakeId();
    const a = setup(id);
    await a.sync.start();
    a.account.place(order);
    const api = id.api;
    let lose = true;
    id.api = async (path, init) => {
      const r = await api(path, init as never);
      if (init?.method === "PUT" && lose) throw ((lose = false), new TypeError("answer lost"));
      return r as never;
    };
    (a.sync as unknown as { deps: { api: unknown } }).deps.api = id.api;
    await a.sync.sync();
    expect(a.sync.status).toBe("error");
    await a.sync.sync();
    expect(a.sync.status).toBe("synced");
    expect(id.state?.positions).toHaveLength(1);
  });

  it("nothing new writes nothing; a reset elsewhere resets here", async () => {
    const id = new FakeId();
    const a = setup(id);
    await a.sync.start();
    a.account.place(order);
    await a.sync.sync();
    id.calls = [];
    await a.sync.sync();
    expect(id.calls).toEqual(["GET account/paper"]);
    id.state = null;
    id.updatedAt = null;
    await a.sync.sync();
    expect(a.account.state().positions).toEqual([]);
    expect(a.account.state().balance).toBe(10000);
  });

  it("a browser that synced before joining existed takes a newer copy as it is", async () => {
    const id = new FakeId();
    const a = setup(id);
    await a.sync.start();
    a.account.place(order);
    await a.sync.sync();
    const old = setup(id);
    old.account.restore(id.state!);
    old.storage.setItem(SYNC_KEY, JSON.stringify({ base: 1, posted: 9 }));
    const again = new PaperSync(old.account, {
      ...(old.sync as unknown as { deps: ConstructorParameters<typeof PaperSync>[1] }).deps,
    });
    await again.start();
    expect(old.account.state().positions).toHaveLength(1);
    expect(id.state?.positions).toHaveLength(1);
  });

  it("an unreachable ID shows an error, never throws", async () => {
    const id = new FakeId();
    const { sync } = setup(id);
    id.down = true;
    await sync.start();
    expect(sync.status).toBe("error");
  });
});

describe("sync helpers", () => {
  it("cuts the journal and history to fit", () => {
    const acc = new PaperAccount({ clock: () => 0 });
    const state = acc.state();
    const big = "x".repeat(250);
    state.journal = Array.from({ length: 400 }, (_, i) => ({
      id: i + 1,
      at: i,
      kind: "fill" as const,
      source: "me" as const,
      text: big,
      ref: null,
    }));
    const blob = syncBlob(state)!;
    expect(blob.journal.length).toBeLessThan(400);
    expect(blob.journal.at(-1)!.id).toBe(400);
    expect(JSON.stringify(blob).length).toBeLessThanOrEqual(MAX_SYNC_BYTES);
  });

  it("sends only the fields ID accepts", () => {
    const e = wireEntry({
      id: 9,
      at: 5,
      kind: "close",
      source: "bot",
      text: "Closed",
      ref: 2,
      pnl: 3,
      side: "BUY",
    });
    expect(e).toEqual({ at: 5, kind: "close", source: "bot", text: "Closed", ref: 2 });
  });

  it("reads ID's journal and leaves out what it cannot show", () => {
    const list = entriesFromId({
      entries: [
        { id: 4, at: 1, kind: "fill", source: "me", symbol: "XAUUSD", text: "a", ref: 1 },
        { id: 5, at: 2, kind: "other", source: "me", text: "b", ref: null },
        { id: 6, at: 3, kind: "fill", source: "someone", text: "c", ref: "x" },
      ],
    });
    expect(list.map((e) => e.id)).toEqual([4]);
  });
});
