import { describe, expect, it } from "vitest";
import { enAccount } from "../src/i18n/en-account";
import {
  alertError,
  messageTemplate,
  parseAlertData,
  passphraseOk,
} from "../src/trader/alert-source";

describe("TradingView alerts", () => {
  it("reads the answer defensively", () => {
    expect(parseAlertData(null)).toBeNull();
    expect(parseAlertData({ error: "not_found" })).toBeNull();
    expect(
      parseAlertData({
        source: { createdAt: 5, lastAt: null, passphrase: true },
        events: [{ id: "a", at: 1, text: "x", state: "drafted", error: null }, { state: "odd" }, 3],
      }),
    ).toEqual({
      source: { createdAt: 5, lastAt: null, passphrase: true },
      events: [{ id: "a", at: 1, text: "x", state: "drafted", error: null }],
    });
    expect(parseAlertData({ source: null, events: [] })).toEqual({ source: null, events: [] });
  });

  it("templates are valid JSON with a stop; only a strategy follows the position", () => {
    const alert = JSON.parse(messageTemplate("alert"));
    expect(alert).toMatchObject({ symbol: "{{ticker}}", side: "buy", stop_pct: 1 });
    expect(alert).not.toHaveProperty("position");
    expect(alert).not.toHaveProperty("passphrase");
    expect(JSON.parse(messageTemplate("strategy", "blue river 7"))).toMatchObject({
      side: "{{strategy.order.action}}",
      position: "{{strategy.market_position}}",
      passphrase: "blue river 7",
    });
  });

  it("checks the passphrase like TradeGlot ID", () => {
    expect(["", "blue river 7", "x".repeat(64)].every(passphraseOk)).toBe(true);
    expect(["short", ' padded one"', 'a "quote" here', "x".repeat(65)].some(passphraseOk)).toBe(
      false,
    );
  });

  it("every known refusal has words", () => {
    for (const key of Object.keys(enAccount).filter((k) => k.startsWith("acct.alert.err."))) {
      const code = key.slice("acct.alert.err.".length);
      expect(alertError(code)).toBe(code === "other" ? null : code);
    }
  });
});
