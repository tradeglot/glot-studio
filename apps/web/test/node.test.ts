import { describe, expect, it } from "vitest";
import {
  installLine,
  shareState,
  stageOf,
  whenOf,
  type Machine,
  type Share,
} from "../src/trader/machines";
import { scaleTop } from "../src/ui/node/network";
import { nodeSection } from "../src/ui/node/sections";
import { MAP, WHERE, land, place } from "../src/ui/node/world";

const share = (p: Partial<Share> = {}): Share => ({
  on: true,
  open: false,
  idleOnly: true,
  away: false,
  hours: null,
  pausedUntil: null,
  suspended: false,
  ...p,
});
const machine = (p: Partial<Machine>): Machine => ({
  id: "node_1",
  name: "Mac",
  class: "B",
  machine: {},
  online: true,
  lastSeenAt: 0,
  setup: null,
  share: share(),
  ...p,
});

describe("the Node workspace", () => {
  it("reads its sections from the address and leaves other addresses alone", () => {
    expect(["#node", "#node/network", "#node/none"].map(nodeSection)).toEqual([
      "machines",
      "network",
      "machines",
    ]);
    expect(["", "#nodes", "#trade/account"].map(nodeSection)).toEqual([null, null, null]);
  });

  it("puts nothing but the code of the expected shape into the install line", () => {
    expect(installLine("mac", "AB12-CD34")).toMatch(/--code AB12-CD34$/);
    expect(installLine("win", "AB12-CD34")).toMatch(/-Code AB12-CD34$/);
    expect(() => installLine("mac", "A; rm -rf ~")).toThrow();
  });

  it("says where a machine stands", () => {
    const step = (s: string) => machine({ setup: { step: s, done: null, total: null } });
    expect(stageOf(machine({ class: "A", online: false }))).toBe("small");
    expect(stageOf({ ...step("ready"), online: false })).toBe("offline");
    expect(["engine", "download", "measure", "ready", "new"].map((s) => stageOf(step(s)))).toEqual([
      "engine",
      "download",
      "measure",
      "ready",
      "engine",
    ]);
  });

  it("explains why the network does or does not use a machine now", () => {
    expect(shareState(share({ suspended: true, open: true }), 0)).toBe("suspended");
    expect(shareState(share({ pausedUntil: 5 }), 1)).toBe("paused");
    expect(shareState(share({ pausedUntil: 5, open: true }), 9)).toBe("open");
    expect(shareState(share(), 0)).toBe("inUse");
    expect(shareState(share({ away: null }), 0)).toBe("asking");
    expect(shareState(share({ idleOnly: false }), 0)).toBe("outside");
    expect(whenOf(share({ idleOnly: false, hours: { from: 1, to: 2, tz: "UTC" } }))).toBe("hours");
  });

  it("scales the growth chart to a round number", () => {
    expect([0, 5, 6, 9, 11, 214, 400, 801].map(scaleTop)).toEqual([
      4, 6, 6, 10, 20, 300, 400, 1000,
    ]);
  });

  it("keeps every land dot and country mark on the map", () => {
    const dots = [...land().matchAll(/M(-?[\d.]+) (-?[\d.]+)h0/g)].map((m) => [+m[1]!, +m[2]!]);
    expect(dots).toHaveLength(2720);
    const marks = Object.values(WHERE).map(([lat, lon]) => place(lat, lon));
    for (const [x, y] of [...dots, ...marks])
      expect(x! >= 0 && x! <= MAP.width && y! >= 0 && y! <= MAP.height).toBe(true);
  });
});
