import type { JournalEntry } from "@glot-studio/paper";
import { describe, expect, it } from "vitest";
import {
  INBOX_KEY,
  INBOX_MAX,
  Inbox,
  automationStopped,
  connectionProblems,
  filterTab,
  fromJournal,
} from "../src/trader/inbox";

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const entry = (id: number, kind: JournalEntry["kind"], text = `line ${id}`): JournalEntry => ({
  id,
  at: id * 1000,
  kind,
  source: "me",
  text,
  ref: null,
});

describe("producers", () => {
  it("journal: blocked needs you, fills and closes are done, others are skipped", () => {
    expect(fromJournal(entry(1, "blocked"))).toMatchObject({ kind: "blocked", text: "line 1" });
    expect(fromJournal(entry(2, "fill"))).toMatchObject({ kind: "done" });
    expect(
      fromJournal(entry(3, "close", "Closed Buy 0.1 BTCUSDT @ 80 (stop): −2.00 USD")),
    ).toMatchObject({ kind: "done" });
    expect(fromJournal(entry(4, "modify"))).toBeNull();
    expect(fromJournal(entry(5, "rules"))).toBeNull();
  });

  it("connections: a status that is not ok, or expired access", () => {
    const body = {
      venues: [
        { venue: "binance", name: "Binance", connected: true, status: "revoked" },
        { venue: "kraken", name: "Kraken", connected: true, expiresAt: 10 },
        { venue: "okx", name: "OKX", connected: true, status: "ok" },
        { venue: "bybit", name: "Bybit", connected: false, status: "revoked" },
      ],
    };
    const items = connectionProblems(body, 100);
    expect(items.map((i) => i.vars?.name)).toEqual(["Binance", "Kraken"]);
    expect(items[1]!.key).toBe("trader.inbox.text.connExpired");
    expect(connectionProblems(null, 1)).toEqual([]);
  });

  it("automation: an item only while stopped", () => {
    expect(automationStopped({ stopped: false }, 1)).toBeNull();
    expect(automationStopped({ stopped: true, since: 7, reason: "manual" }, 9)).toMatchObject({
      at: 7,
      kind: "blocked",
      key: "trader.inbox.text.autoStoppedWhy",
      dedupe: "auto:7",
    });
  });
});

describe("Inbox", () => {
  it("first sync remembers the journal; later lines become items", () => {
    const inbox = new Inbox(new Memory());
    inbox.syncJournal([entry(1, "blocked"), entry(2, "fill")]);
    expect(inbox.list()).toEqual([]);
    inbox.syncJournal([
      entry(1, "blocked"),
      entry(2, "fill"),
      entry(3, "blocked"),
      entry(4, "close"),
    ]);
    expect(inbox.list().map((i) => i.kind)).toEqual(["done", "blocked"]);
    expect(inbox.count()).toBe(1);
    inbox.syncJournal([
      entry(1, "blocked"),
      entry(2, "fill"),
      entry(3, "blocked"),
      entry(4, "close"),
    ]);
    expect(inbox.list()).toHaveLength(2);
  });

  it("a reset journal starts over", () => {
    const inbox = new Inbox(new Memory());
    inbox.syncJournal([entry(5, "fill")]);
    inbox.syncJournal([entry(1, "blocked")]);
    expect(inbox.count()).toBe(1);
  });

  it("read state moves an item from Needs you to Done; tabs", () => {
    const inbox = new Inbox(new Memory());
    const a = inbox.add({ at: 2, kind: "alert", key: "trader.inbox.text.alert", vars: {} })!;
    inbox.add({ at: 1, kind: "done", text: "Closed" });
    expect(filterTab(inbox.list(), "needs")).toHaveLength(1);
    expect(filterTab(inbox.list(), "done")).toHaveLength(1);
    inbox.markRead(a.id);
    expect(inbox.count()).toBe(0);
    expect(filterTab(inbox.list(), "done")).toHaveLength(2);
    expect(filterTab(inbox.list(), "all")).toHaveLength(2);
  });

  it("dedupes, keeps newest first and at most 500, and stores under glot.inbox.v1", () => {
    const mem = new Memory();
    const inbox = new Inbox(mem);
    expect(inbox.add({ at: 1, kind: "connection", text: "x", dedupe: "c" })).not.toBeNull();
    expect(inbox.add({ at: 2, kind: "connection", text: "x", dedupe: "c" })).toBeNull();
    for (let i = 0; i < INBOX_MAX + 5; i++) inbox.add({ at: 10 + i, kind: "done", text: `n${i}` });
    expect(inbox.list()).toHaveLength(INBOX_MAX);
    expect(inbox.list()[0]!.text).toBe(`n${INBOX_MAX + 4}`);
    const again = new Inbox(mem);
    expect(again.list()).toHaveLength(INBOX_MAX);
    again.markAllRead();
    expect(JSON.parse(mem.getItem(INBOX_KEY)!).items.every((i: { read: boolean }) => i.read)).toBe(
      true,
    );
  });

  it("drops broken stored data", () => {
    const mem = new Memory();
    mem.setItem(INBOX_KEY, JSON.stringify({ items: [{ id: "a" }, null], journalSeen: "x" }));
    const inbox = new Inbox(mem);
    expect(inbox.list()).toEqual([]);
    inbox.syncJournal([entry(1, "blocked")]);
    expect(inbox.list()).toEqual([]);
  });
});
