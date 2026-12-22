import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import {
  eventKind,
  mandateFor,
  parseJournal,
  parseMandates,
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
  mandateId: null,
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
  it("sends Glot source and an A3 mandate", () => {
    const r = sessionBody({
      ...FORM,
      strategy: "source",
      source: "strategy x",
      level: "A3",
      mandateId: "m1",
      targetPct: "2",
    });
    expect(r).toMatchObject({
      body: { level: "A3", mandateId: "m1", config: { source: "strategy x", targetPct: 2 } },
    });
  });
  it("names the first wrong field", () => {
    expect(sessionBody({ ...FORM, name: "" })).toEqual({ problem: "name" });
    expect(sessionBody({ ...FORM, fast: "30", slow: "20" })).toEqual({ problem: "rule" });
    expect(sessionBody({ ...FORM, stopPct: "" })).toEqual({ problem: "stopPct" });
    expect(sessionBody({ ...FORM, riskPct: "6" })).toEqual({ problem: "riskPct" });
    expect(sessionBody({ ...FORM, maxPositions: "1.5" })).toEqual({ problem: "maxPositions" });
    expect(sessionBody({ ...FORM, strategy: "source" })).toEqual({ problem: "source" });
    expect(sessionBody({ ...FORM, level: "A3" })).toEqual({ problem: "mandate" });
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
  it("finds a bot mandate for a symbol", () => {
    const m = parseMandates({
      active: [
        { id: "m1", decider: "acme", symbols: ["XAUUSD"], maxRiskPct: 1, maxOpen: 3, endsAt: 9 },
        { id: "m2", decider: "bot:ema", symbols: ["XAUUSD"], maxRiskPct: 1, maxOpen: 3, endsAt: 9 },
      ],
    });
    expect(mandateFor(m, "xauusd")?.id).toBe("m2");
    expect(mandateFor(m, "EURUSD")).toBeNull();
  });
  it("puts refusals in words", () => {
    const compile = new AccountError("glot_compile", 422, { message: "3:5 E001 unknown name" });
    expect(refusal(compile)).toEqual({ key: "auto.err.compile", detail: "3:5 E001 unknown name" });
    expect(refusal(new AccountError("engine_unavailable", 503)).key).toBe("auto.err.engine");
    expect(refusal(new AccountError("automation_stopped", 423)).key).toBe("auto.err.stopped");
    expect(refusal(new TypeError("offline")).key).toBe("auto.err.network");
  });
});
