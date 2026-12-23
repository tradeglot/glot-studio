import { describe, expect, it } from "vitest";
import * as paper from "./index";

describe("public API", () => {
  it("exports the account, gate, journal and store and nothing that talks to a venue", () => {
    const names = Object.keys(paper).sort();
    expect(names).toEqual(
      [
        "DEFAULT_RULES",
        "GATE_KEYS",
        "Journal",
        "MAX_EQUITY_DAYS",
        "mergeAccounts",
        "mergeJournals",
        "OLD_KEY",
        "PaperAccount",
        "STATE_VERSION",
        "START_BALANCE",
        "STORE_KEY",
        "checkDraft",
        "checkProtect",
        "describeLine",
        "exitPrice",
        "freshState",
        "loadAccount",
        "marketEntry",
        "onLossSide",
        "pnlAt",
        "referencePrice",
        "saveAccount",
        "targetLine",
        "uncountedCloses",
        "unitsPerLot",
      ].sort(),
    );
  });
});

describe("no network", () => {
  it("no source file calls fetch, WebSocket, XMLHttpRequest, sendBeacon or reads the clock", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const dir = new URL(".", import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const text = readFileSync(new URL(f, dir), "utf8");
      expect(text, f).not.toMatch(
        /\bfetch\(|WebSocket|XMLHttpRequest|sendBeacon|Date\.now|EventSource/,
      );
    }
  });
});
