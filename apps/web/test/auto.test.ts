import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import {
  eventKind,
  parseJournal,
  parseSessions,
  pnlOf,
  refusal,
  sessionBody,
  type FormValues,
} from "../src/trader/auto-sessions";
import { setPartner } from "../src/partner";

// A made-up AI analytics partner.
setPartner({ id: "acme", name: "Acme" });

// Made-up sessions and journal lines in TradeGlot ID's answer shapes; not market data.
const FORM: FormValues = {
  name: " Gold  cross ",
  symbol: "xauusd",
  timeframe: "M15",
  strategy: "rule",
  fast: "9",
  slow: "21",
  source: "",
  riskPct: "0.5",
  maxPositions: "2",
  stopPct: "1",
  targetPct: "",
  level: "A2",
};

describe("session form body", () => {
  it("builds the body ID checks", () => {
    expect(sessionBody(FORM)).toEqual({
      body: {
        kind: "glot",
        name: "Gold cross",
        symbol: "XAUUSD",
        timeframe: "M15",
        level: "A2",
        config: {
          riskPct: 0.5,
          maxPositions: 2,
          stopPct: 1,
          rule: { type: "ma_cross", fast: 9, slow: 21 },
        },
      },
    });
  });
  it("sends Glot source, and at A3 the limits with the start", () => {
    const r = sessionBody({
      ...FORM,
      strategy: "source",
      source: "strategy x",
      level: "A3",
      dailyLossPct: "2",
      pauseDrawdownPct: "6",
      days: 7,
      targetPct: "2",
    });
    expect(r).toMatchObject({
      body: {
        level: "A3",
        grant: { dailyLossPct: 2, pauseDrawdownPct: 6, days: 7 },
        config: { source: "strategy x", targetPct: 2 },
      },
    });
    expect((r as { body: { config: object } }).body.config).not.toHaveProperty("dailyLossPct");
  });
  it("keeps the loss limits in the bot's own numbers when it asks first", () => {
    const r = sessionBody({ ...FORM, dailyLossPct: "1", pauseDrawdownPct: "3", days: 7 });
    expect(r).toMatchObject({ body: { config: { dailyLossPct: 1, pauseDrawdownPct: 3 } } });
    expect((r as { body: object }).body).not.toHaveProperty("grant");
  });
  it("names the first wrong field", () => {
    expect(sessionBody({ ...FORM, name: "" })).toEqual({ problem: "name" });
    expect(sessionBody({ ...FORM, fast: "30", slow: "20" })).toEqual({ problem: "rule" });
    expect(sessionBody({ ...FORM, stopPct: "" })).toEqual({ problem: "stopPct" });
    expect(sessionBody({ ...FORM, riskPct: "6" })).toEqual({ problem: "riskPct" });
    expect(sessionBody({ ...FORM, maxPositions: "1.5" })).toEqual({ problem: "maxPositions" });
    expect(sessionBody({ ...FORM, strategy: "source" })).toEqual({ problem: "source" });
    expect(sessionBody({ ...FORM, level: "A3" })).toEqual({ problem: "dailyLossPct" });
    expect(sessionBody({ ...FORM, pauseDrawdownPct: "60" })).toEqual({
      problem: "pauseDrawdownPct",
    });
    const self = { ...FORM, level: "A3" as const, dailyLossPct: "1", pauseDrawdownPct: "3" };
    expect(sessionBody({ ...self, days: 31 })).toEqual({ problem: "days" });
  });
});

describe("answers", () => {
  it("reads sessions defensively", () => {
    const r = parseSessions({
      sessions: [
        { id: "pss_1", name: "A", state: "paused", config: { riskPct: 1 } },
        { bad: true },
      ],
      maxRunning: 5,
    });
    expect(r.sessions).toHaveLength(1);
    expect(r.sessions[0]).toMatchObject({ id: "pss_1", state: "paused", lastError: null });
    expect(parseSessions(null)).toEqual({ sessions: [], maxRunning: 5 });
  });
  it("sums P/L from close lines", () => {
    const j = parseJournal({
      journal: [
        {
          id: 3,
          at: 3,
          kind: "close",
          text: "Paper close (stop): BUY 0.1 XAUUSD @ 4100, P/L -6.20",
          ref: "pss_1",
        },
        {
          id: 2,
          at: 2,
          kind: "close",
          text: "Paper close (target): BUY 0.1 XAUUSD @ 4150, P/L 1,021.50",
          ref: "pss_1",
        },
        { id: 1, at: 1, kind: "fill", text: "Paper fill: BUY 0.1 XAUUSD", ref: "pss_1" },
      ],
    });
    expect(pnlOf(j)).toBe(1015.3);
    expect(pnlOf(j.filter((r) => r.kind === "fill"))).toBeNull();
    expect(eventKind("fill")).toBe("filled");
    expect(eventKind("proposal")).toBe("proposed");
  });
  it("puts refusals in words", () => {
    const compile = new AccountError("glot_compile", 422, { message: "3:5 E001 unknown name" });
    expect(refusal(compile)).toEqual({ key: "auto.err.compile", detail: "3:5 E001 unknown name" });
    expect(refusal(new AccountError("engine_unavailable", 503)).key).toBe("auto.err.engine");
    expect(refusal(new AccountError("automation_stopped", 423)).key).toBe("auto.err.stopped");
    expect(refusal(new AccountError("above_money_rules", 400)).key).toBe("auto.err.moneyRules");
    expect(refusal(new AccountError("too_many_mandates", 409, { max: 10 }))).toEqual({
      key: "auto.err.tooManyLimits",
      vars: { n: 10 },
    });
    expect(refusal(new TypeError("offline")).key).toBe("auto.err.network");
  });
});
