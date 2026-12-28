import { describe, expect, it } from "vitest";
import { parseMandates, sessionBody, type ServerSession } from "../src/trader/auto-sessions";
import { amounts, pickSize, sizeLimits, starterForm } from "../src/trader/bot-start";
import { parseApps } from "../src/trader/connected-apps";
import {
  capsOf,
  daysLeft,
  DEFAULT_CAPS,
  deciderName,
  limitOf,
  needsRenewal,
  spareLimits,
} from "../src/trader/mandates";
import { setPartner } from "../src/partner";

// A made-up AI analytics partner.
setPartner({ id: "acme", name: "Acme" });

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 22, 9, 0);
const FULL = { equity: 10_000, peak: 10_000 };

describe("start card suggestions", () => {
  it("offers three amounts in dollars from the highest equity", () => {
    expect(amounts(DEFAULT_CAPS, FULL).map((a) => a.usd)).toEqual([300, 600, 800]);
    expect(amounts(DEFAULT_CAPS, { equity: 10_100, peak: 10_000 })[0]!.usd).toBeCloseTo(303);
  });
  it("never goes above the money rules, and drops amounts that became the same", () => {
    const tight = { maxRiskPct: 0.3, dailyLossPct: 1.5, pauseDrawdownPct: 6, maxOpen: 1 };
    expect(sizeLimits("high", tight)).toEqual({
      riskPct: 0.3,
      dailyLossPct: 1.5,
      pauseDrawdownPct: 6,
      maxPositions: 1,
    });
    expect(amounts(tight, FULL).map((a) => a.size)).toEqual(["low", "mid"]);
  });
  it("skips amounts the account is already past", () => {
    const list = amounts(DEFAULT_CAPS, { equity: 9_600, peak: 10_000 });
    expect(list.map((a) => a.past)).toEqual([true, false, false]);
    expect(pickSize(list, "low")).toBe("mid");
    expect(pickSize(list, "high")).toBe("high");
    expect(pickSize(amounts(DEFAULT_CAPS, { equity: 9_000, peak: 10_000 }), "low")).toBeNull();
  });
  it("starts the sample bot with every number filled in", () => {
    expect(sessionBody(starterForm("Sample", "low", "A3", DEFAULT_CAPS))).toEqual({
      body: {
        kind: "glot",
        name: "Sample",
        symbol: "XAUUSD",
        timeframe: "M15",
        level: "A3",
        config: {
          riskPct: 0.25,
          maxPositions: 1,
          stopPct: 0.5,
          targetPct: 1,
          rule: { type: "ma_cross", fast: 9, slow: 21 },
        },
        grant: { dailyLossPct: 1, pauseDrawdownPct: 3, days: 7 },
      },
    });
  });
});

describe("limits of a bot", () => {
  const bot = (over: Partial<ServerSession> = {}): ServerSession => ({
    id: "pss_1",
    kind: "glot",
    name: "Gold",
    symbol: "XAUUSD",
    timeframe: "M15",
    level: "A3",
    mandateId: "m1",
    state: "running",
    money: "paper",
    accountNo: null,
    unsigned: false,
    config: {},
    lastError: null,
    createdAt: 1,
    ...over,
  });
  const limits = parseMandates({
    active: [
      { id: "m1", decider: "bot:Gold", symbols: ["XAUUSD"], endsAt: NOW + 5 * DAY },
      { id: "m2", decider: "acme", symbols: ["XAUUSD"], endsAt: NOW + DAY },
    ],
  });

  it("finds a bot's limits until they end", () => {
    expect(limitOf(bot(), limits, NOW)?.id).toBe("m1");
    expect(daysLeft(limits[0]!, NOW)).toBe(5);
    expect(limitOf(bot(), limits, NOW + 6 * DAY)).toBeNull();
  });
  it("offers a renewal near and after the end, only to a bot that runs by itself", () => {
    expect(needsRenewal(bot(), limits, NOW)).toBe(false);
    expect(needsRenewal(bot({ mandateId: "m2" }), limits, NOW)).toBe(true);
    expect(needsRenewal(bot({ mandateId: null, state: "paused" }), limits, NOW)).toBe(true);
    expect(needsRenewal(bot({ mandateId: null, state: "stopped" }), limits, NOW)).toBe(false);
    expect(needsRenewal(bot({ level: "A2", mandateId: null }), limits, NOW)).toBe(false);
  });
  it("lists limits no bot uses", () => {
    expect(spareLimits(limits, [bot()]).map((m) => m.id)).toEqual(["m2"]);
    expect(spareLimits(limits, [bot({ state: "stopped" })])).toHaveLength(2);
  });
  it("names who decides and reads the money rules with defaults for gaps", () => {
    expect(deciderName("acme")).toBe("Acme");
    expect(deciderName("bot:Gold cross")).toBe("Gold cross");
    expect(capsOf({ rules: { maxRiskPct: 0.5, dailyLossPct: "x" } })).toEqual({
      ...DEFAULT_CAPS,
      maxRiskPct: 0.5,
    });
    expect(capsOf(null)).toEqual(DEFAULT_CAPS);
  });
});

describe("connected apps", () => {
  it("reads outside apps and leaves out TradeGlot's own", () => {
    const apps = [
      { id: "g1", name: "Claude", scopes: ["market:read", "trade:propose"], own: false },
      { id: "g2", name: "Reader", scopes: ["market:read"] },
      { id: "g3", name: "TradeGlot phone", scopes: ["account:automation"], own: true },
      { name: "no id" },
    ];
    expect(parseApps({ apps })).toEqual([
      { id: "g1", name: "Claude", drafts: true },
      { id: "g2", name: "Reader", drafts: false },
    ]);
    expect(parseApps(null)).toEqual([]);
  });
});
