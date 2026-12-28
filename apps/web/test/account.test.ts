import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { vi } from "../src/i18n/vi";
import { accountViewFromHash } from "../src/ui/account/section";
import { readTraderPrefs, validZone, zoneChoices } from "../src/trader/trader-prefs";
import {
  CATALOG,
  KEY_ERRORS,
  catalogWith,
  countryOf,
  filterCatalog,
  fold,
  hasMandate,
  keyLooksValid,
  keyOutcome,
  parsePartners,
  parseShares,
  parseVenues,
  permissionWords,
  realOnIn,
} from "../src/trader/venues";
import { setPartner } from "../src/partner";

// A made-up AI analytics partner.
setPartner({ id: "acme", name: "Acme" });

const KEY = "a".repeat(64);

describe("reading TradeGlot ID answers", () => {
  it("keeps well-formed venues and leaves out the rest", () => {
    const row = {
      kind: "key",
      on: false,
      connected: false,
      level: "A0",
      passphrase: false,
      tradeIp: null,
    };
    const v = parseVenues({
      venues: [
        { id: "binance", name: "Binance", kind: "key", on: false, connected: true, level: "A0" },
        { id: "okx", name: "OKX", kind: "key", on: true, passphrase: true, tradeIp: "203.0.113.7" },
        { id: "coinbase", name: "Coinbase", kind: "oauth", on: true, connected: false },
        { id: "x", name: "X", kind: "trade" },
        { name: "no id", kind: "key" },
        null,
      ],
    });
    expect(v).toEqual([
      { ...row, id: "binance", name: "Binance", connected: true },
      { ...row, id: "okx", name: "OKX", on: true, passphrase: true, tradeIp: "203.0.113.7" },
      { ...row, id: "coinbase", name: "Coinbase", kind: "oauth", on: true },
    ]);
    expect(parseVenues(null)).toEqual([]);
    expect(parseVenues({ venues: "no" })).toEqual([]);
  });

  it("reads partners, shares (all off by default), country, switch and mandates", () => {
    expect(parsePartners({ partners: [{ id: "acme", name: "Acme" }, {}] })).toEqual(["acme"]);
    expect(parseShares(null)).toEqual({
      balance: false,
      rules: false,
      lexicon: false,
      history90d: false,
    });
    expect(parseShares({ shares: { balance: true, rules: "yes" } }).balance).toBe(true);
    expect(parseShares({ shares: { balance: true, rules: "yes" } }).rules).toBe(false);
    expect(countryOf({ country: "vn" })).toBe("VN");
    expect(countryOf({ country: "Vietnam" })).toBeNull();
    expect(realOnIn({ realA01: false, realA2: false, realA3: false })).toBe(false);
    expect(realOnIn({ realA2: true })).toBe(true);
    expect(hasMandate({ active: [], past: [{}] })).toBe(false);
    expect(hasMandate({ active: [{ id: "m1" }] })).toBe(true);
  });
});

describe("catalog", () => {
  it("adds venues ID lists that the static catalog does not know", () => {
    const list = catalogWith(
      parseVenues({ venues: [{ id: "gemini", name: "Gemini", kind: "key" }] }),
    );
    expect(list.map((e) => e.id)).toEqual(["acme", ...CATALOG.map((e) => e.id), "gemini"]);
    expect(list.at(-1)!.how).toBe("key");
  });

  it("matches without accents and on kind words", () => {
    expect(fold("Sàn Đỏ")).toBe("san do");
    expect(filterCatalog(CATALOG, "bin").map((e) => e.id)).toEqual(["binance"]);
    expect(
      filterCatalog(CATALOG, "san", (e) => (e.kind === "crypto" ? "Sàn crypto" : "")),
    ).toHaveLength(7);
    expect(filterCatalog(CATALOG, "  ")).toHaveLength(CATALOG.length);
  });

  it("offers no venue a way to trade: every key venue is read only, only FxBookCopy takes a pass, only MT5 demo a password", () => {
    expect(CATALOG.filter((e) => e.how === "pass").map((e) => e.id)).toEqual(["fxbookcopy"]);
    expect(
      CATALOG.every((e) =>
        ["partner", "key", "oauth", "ea", "pass", "login", "webhook"].includes(e.how),
      ),
    ).toBe(true);
    expect(CATALOG.filter((e) => e.how === "login").map((e) => e.kind)).toEqual(["mt5demo"]);
  });
});

describe("key form", () => {
  it("checks Binance key shapes before anything is sent", () => {
    expect(keyLooksValid("binance", KEY, KEY)).toBe(true);
    expect(keyLooksValid("binance", ` ${KEY} `, KEY)).toBe(true);
    expect(keyLooksValid("binance", "short", KEY)).toBe(false);
    expect(keyLooksValid("binance", KEY, `${KEY.slice(1)}!`)).toBe(false);
    expect(keyLooksValid("other", "abcdefgh", "abcdefgh")).toBe(true);
  });

  it("checks each venue's own key and secret shapes", () => {
    const uuid = "0a1b2c3d-0a1b-0a1b-0a1b-0a1b2c3d4e5f";
    expect(keyLooksValid("okx", uuid, "A1".repeat(16))).toBe(true);
    expect(keyLooksValid("okx", KEY, "A1".repeat(16))).toBe(false);
    expect(keyLooksValid("bybit", "Ab3".repeat(6), "Zz9".repeat(12))).toBe(true);
    expect(keyLooksValid("bybit", "Ab3".repeat(6), "short")).toBe(false);
    expect(keyLooksValid("kraken", "a+/9".repeat(14), `${"a+/9".repeat(21)}ab==`)).toBe(true);
    expect(keyLooksValid("kraken", "a+/9".repeat(14), "a-_9".repeat(22))).toBe(false);
    const token = `${"0a1b".repeat(8)}-${"2c3d".repeat(8)}`;
    expect(keyLooksValid("oanda", "001-011-1234567-001", token)).toBe(true);
    expect(keyLooksValid("oanda", token, token)).toBe(false);
    expect(keyLooksValid("ibkr", "1234567", "123456789012345678901234")).toBe(true);
    expect(keyLooksValid("ibkr", "1234567", token)).toBe(false);
  });

  it("names each refused permission once, whatever the venue calls it", () => {
    expect(permissionWords(["withdraw-funds", "add-withdraw-address", "Withdraw"])).toBe(
      "withdrawals, withdrawal addresses",
    );
    expect(permissionWords(["AccountTransfer", "SubMemberTransfer"])).toBe("transfers");
  });

  it("turns test answers into words", () => {
    expect(
      keyOutcome({ ok: true, canRead: true, canTrade: false, canWithdraw: false }, 200, "test"),
    ).toEqual({ tone: "ok", key: "works", refused: [] });
    expect(keyOutcome({ ok: true, canTrade: true }, 200, "test").key).toBe("worksTrade");
    expect(keyOutcome({ ok: true, canWithdraw: true }, 200, "test").key).toBe("unsafe_permissions");
    expect(keyOutcome({ ok: true }, 200, "save")).toEqual({
      tone: "ok",
      key: "saved",
      refused: [],
    });
  });

  it("reads refusals: withdraw permission, vault off, unknown codes", () => {
    const refused = keyOutcome(
      { ok: false, error: "unsafe_permissions", refused: ["enableWithdrawals", 3], message: "x" },
      422,
      "save",
    );
    expect(refused).toEqual({
      tone: "problem",
      key: "unsafe_permissions",
      refused: ["enableWithdrawals"],
    });
    expect(permissionWords(refused.refused)).toBe("withdrawals");
    expect(keyOutcome({ ok: false, error: "vault_off" }, 503, "save").key).toBe("vault_off");
    expect(keyOutcome({}, 503, "save").key).toBe("vault_off");
    expect(keyOutcome({ error: "rate_limited" }, 503, "test").key).toBe("rate_limited");
    expect(keyOutcome({ error: "teapot" }, 418, "test").key).toBe("failed");
    expect(keyOutcome({}, 401, "test").key).toBe("signed_out");
  });

  it("has words in both languages for every outcome", () => {
    for (const k of [...KEY_ERRORS, "works", "worksTrade", "saved", "failed"]) {
      const key = `acct.result.${k}` as keyof typeof en;
      expect(en[key], k).toBeTruthy();
      expect(vi[key], k).toBeTruthy();
    }
  });
});

describe("trader prefs", () => {
  it("falls back to defaults and keeps A2 proposals on", () => {
    const p = readTraderPrefs(
      '{"notify":{"alerts":false,"proposals":false,"news":"x"},"voice":{"draft":false},"timeZone":"Mars/Base"}',
    );
    expect(p.notify).toEqual({
      proposals: true,
      blocked: true,
      alerts: false,
      report: true,
      news: false,
    });
    expect(p.voice).toEqual({ draft: false, read: false });
    expect(p.timeZone).toBe("browser");
    expect(readTraderPrefs("{oops").timeZone).toBe("browser");
    expect(readTraderPrefs('{"timeZone":"Asia/Tokyo"}').timeZone).toBe("Asia/Tokyo");
  });

  it("lists valid zones once, the browser's first", () => {
    expect(validZone("UTC")).toBe(true);
    expect(validZone("Nowhere/Here")).toBe(false);
    const z = zoneChoices("Asia/Tokyo");
    expect(z[0]).toBe("Asia/Tokyo");
    expect(new Set(z).size).toBe(z.length);
  });
});

describe("account address", () => {
  it("reads the view from the hash", () => {
    expect(accountViewFromHash("#trade/account")).toBe("account");
    expect(accountViewFromHash("#trade/account/connect")).toBe("connect");
    expect(accountViewFromHash("#trade/account/settings")).toBe("settings");
    expect(accountViewFromHash("#trade/account/other")).toBeNull();
    expect(accountViewFromHash("#trade/portfolio")).toBeNull();
  });
});
