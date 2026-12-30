import { describe, expect, it } from "vitest";
import { parseTerminals, presetFile, signalPresetFile } from "../src/trader/terminals";

const row = {
  id: "t1",
  name: "Home Mac",
  status: "online",
  lastSeenAt: 5,
  account: { mode: "demo", currency: "USD", balance: "10000.00", equity: "10025.50" },
  positions: [
    { ticket: "1", symbol: "XAUUSD", side: "buy", volume: "0.10", openPrice: "4116.40" },
    { ticket: "2", symbol: "XAUUSD", side: "hold", volume: "0.10", openPrice: "4116.40" },
  ],
  positionsTotal: 250,
};

describe("MT5 terminals", () => {
  it("reads ID's list and leaves malformed rows out", () => {
    const [x, ...rest] = parseTerminals({ terminals: [row, null, { id: "t2", status: "?" }] });
    expect(rest).toEqual([]);
    expect(x!.positions.map((p) => p.ticket)).toEqual(["1"]);
    expect(x!.positionsTotal).toBe(250);
    expect(x!.account!.margin).toBeNull();
    expect(parseTerminals(null)).toEqual([]);
  });

  it("never shows an unknown account mode as practice", () => {
    const x = parseTerminals({ terminals: [{ ...row, account: { ...row.account, mode: "new" } }] });
    expect(x[0]!.account!.mode).toBe("real");
  });

  it("says signals are on while GlotSignal keeps asking, and writes its preset", () => {
    const at = (signalsAt: unknown) =>
      parseTerminals({ terminals: [{ ...row, signalsAt }] }, 100_000)[0]!.signals;
    expect([at(41_000), at(39_000), at(null), at(undefined)]).toEqual([true, false, false, false]);
    expect(signalPresetFile("https://mcp.tradeglot.com", "tgl_abc")).toContain(
      "InpLinkKey=tgl_abc\r\nInpPopup=true\r\nInpPhone=true\r\n",
    );
  });

  it("writes the EA's own input names into the preset", () => {
    const set = presetFile("https://mcp.tradeglot.com", "tgl_abc");
    expect(set).toContain("InpServerUrl=https://mcp.tradeglot.com\r\nInpLinkKey=tgl_abc\r\n");
  });
});
