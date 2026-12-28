import { afterEach, beforeEach, expect, it, vi } from "vitest";

const starts: string[] = [];
let failing = 0;
vi.mock("@glot-studio/data-feed", async (original) => ({
  ...(await original<object>()),
  LiveFeed: class {
    bars = [{ close: "100" }];
    status = {};
    constructor(
      _adapter: unknown,
      readonly query: string,
    ) {}
    onChange() {}
    onStatus() {}
    stop() {}
    start() {
      starts.push(this.query);
      return failing-- > 0 ? Promise.reject(new Error("down")) : Promise.resolve();
    }
  },
}));

import { WatchFeeds } from "../src/run/watch-feeds";

const VALUE = "live:binance:BTCUSDT";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("location", { search: "" });
  starts.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("tries again when the first request of a feed fails", async () => {
  failing = 2;
  const feeds = new WatchFeeds();
  feeds.sync([VALUE]);
  await vi.advanceTimersByTimeAsync(2000);
  expect(starts).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(starts).toHaveLength(3);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(starts).toHaveLength(3);
});

it("stops trying once nobody needs the price", async () => {
  failing = 5;
  const feeds = new WatchFeeds();
  feeds.sync([VALUE]);
  await vi.advanceTimersByTimeAsync(0);
  feeds.stopAll();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(starts).toHaveLength(1);
});
