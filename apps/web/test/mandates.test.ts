import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import {
  DAY,
  DEFAULT_CAPS,
  botDecider,
  capsOf,
  deciderName,
  endsAtFor,
  signRefusal,
  termsFromMandate,
  termsFromSession,
  termsProblem,
} from "../src/trader/mandates";
import { setPartner } from "../src/partner";

// A made-up AI analytics partner.
setPartner({ id: "acme", name: "Acme" });

const NOW = Date.UTC(2026, 11, 18, 9, 0);
const CAPS = { maxRiskPct: 1, dailyLossPct: 3, pauseDrawdownPct: 8, maxOpen: 3 };

describe("mandate terms", () => {
  it("reads caps from the money rules, with defaults for gaps", () => {
    expect(capsOf({ rules: { maxRiskPct: 0.5, maxOpen: 2, dailyLossPct: "x" } })).toEqual({
      ...DEFAULT_CAPS,
      maxRiskPct: 0.5,
      maxOpen: 2,
    });
    expect(capsOf(null)).toEqual(DEFAULT_CAPS);
  });

  it("makes a decider ID accepts from any session name", () => {
    expect(botDecider("Vàng phiên Âu")).toBe("bot:Vang phien Au");
    expect(botDecider("  #đêm!! ")).toBe("bot:dem");
    expect(botDecider("***")).toBe("bot:Glot bot");
    expect(botDecider("x".repeat(60))).toBe(`bot:${"x".repeat(40)}`);
    expect(deciderName("acme")).toBe("Acme");
    expect(deciderName("bot:Gold cross")).toBe("Gold cross");
  });

  it("ends within 30 days, on a whole minute", () => {
    const end = endsAtFor(NOW, 30);
    expect(end).toBeLessThan(NOW + 30 * DAY);
    expect(end).toBeGreaterThan(NOW + 29 * DAY);
    expect(end % 60_000).toBe(0);
    expect(endsAtFor(NOW, 99)).toBe(end);
  });

  it("prefills from the session form within the money rules", () => {
    const t = termsFromSession(
      { name: "Gold cross", symbol: "xauusd", riskPct: "2", maxPositions: "2" },
      CAPS,
      NOW,
    );
    expect(t).toMatchObject({
      account: "paper",
      decider: "bot:Gold cross",
      symbols: ["XAUUSD"],
      maxRiskPct: 1,
      maxOpen: 2,
      dailyLossPct: 3,
      pauseDrawdownPct: 8,
    });
    expect(termsProblem(t, CAPS, NOW)).toBeNull();
    const low = termsFromSession(
      { name: "x", symbol: "EURUSD", riskPct: "0.25", maxPositions: "1.5" },
      CAPS,
      NOW,
    );
    expect(low.maxRiskPct).toBe(0.25);
    expect(low.maxOpen).toBe(3);
  });

  it("signs an earlier mandate again with a fresh end", () => {
    const m = {
      id: "m1",
      decider: "acme",
      symbols: ["XAUUSD", "BTCUSDT"],
      maxRiskPct: 2,
      maxOpen: 5,
      dailyLossPct: null,
      pauseDrawdownPct: 6,
      endsAt: NOW - DAY,
    };
    const t = termsFromMandate(m, CAPS, NOW, 7);
    expect(t.symbols).toEqual(["BTCUSDT", "XAUUSD"]);
    expect(t).toMatchObject({ maxRiskPct: 1, maxOpen: 3, dailyLossPct: 3, pauseDrawdownPct: 6 });
    expect(t.endsAt).toBeGreaterThan(NOW + 6 * DAY);
  });

  it("names what ID would refuse", () => {
    const ok = termsFromSession(
      { name: "a", symbol: "XAUUSD", riskPct: "1", maxPositions: "1" },
      CAPS,
      NOW,
    );
    expect(termsProblem({ ...ok, symbols: [] }, CAPS, NOW)).toBe("symbols");
    expect(termsProblem({ ...ok, maxRiskPct: 1.5 }, CAPS, NOW)).toBe("limits");
    expect(termsProblem({ ...ok, endsAt: NOW + 31 * DAY }, CAPS, NOW)).toBe("ends");
    expect(termsProblem({ ...ok, decider: "bot:" }, CAPS, NOW)).toBe("decider");
  });

  it("puts refusals in words", () => {
    expect(signRefusal(new AccountError("no_passkey", 409)).key).toBe("mandate.err.noPasskey");
    expect(signRefusal(new AccountError("passkey_invalid", 403)).key).toBe("mandate.err.passkey");
    expect(signRefusal(new AccountError("automation_stopped", 423)).key).toBe(
      "mandate.err.stopped",
    );
    expect(
      signRefusal(new AccountError("above_money_rules", 400, { message: "maxOpen 4 > 3." })),
    ).toEqual({ key: "mandate.err.rules", detail: "maxOpen 4 > 3." });
    expect(signRefusal(new DOMException("no", "NotAllowedError")).key).toBe(
      "mandate.err.cancelled",
    );
    expect(signRefusal(new TypeError("fetch")).key).toBe("mandate.err.network");
    expect(signRefusal(new AccountError("x", 502)).key).toBe("mandate.err.server");
  });
});
