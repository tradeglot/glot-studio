import { describe, expect, it } from "vitest";
import { accountStep, langCookie, pickLang, readLangCookie } from "../src/i18n/pick";

describe("language rule", () => {
  it("saved choice, then the first browser language the Studio has, then country, then English", () => {
    expect(pickLang({ saved: "en", languages: ["vi-VN"] })).toBe("en");
    expect(pickLang({ languages: ["vi-VN", "en-US"] })).toBe("vi");
    expect(pickLang({ languages: ["fr-FR", "en-GB", "vi"] })).toBe("en");
    expect(pickLang({ languages: ["fr-FR", "vi_VN"] })).toBe("vi");
    expect(pickLang({ languages: ["fr-FR"], country: "VN" })).toBe("vi");
    expect(pickLang({ languages: ["en-US"], country: "VN" })).toBe("en");
    expect(pickLang({ languages: ["de-DE"], country: "DE" })).toBe("en");
    expect(pickLang({ saved: "zh", languages: [] })).toBe("en");
  });

  it("reads and writes the tg_lang cookie shared by tradeglot.com pages", () => {
    expect(readLangCookie("a=1; tg_lang=vi; b=2")).toBe("vi");
    expect(readLangCookie("tg_lang=zh")).toBeNull();
    expect(readLangCookie("")).toBeNull();
    expect(langCookie("vi", "studio-preview.tradeglot.com")).toContain("Domain=.tradeglot.com");
    expect(langCookie("en", "tradeglot.com")).toContain("Domain=.tradeglot.com");
    expect(langCookie("en", "localhost")).not.toContain("Domain");
    expect(langCookie("en", "eviltradeglot.com")).not.toContain("Domain");
  });

  it("the account's language wins; an empty account takes an explicit choice", () => {
    expect(accountStep("vi", "en", true)).toEqual({ apply: "vi" });
    expect(accountStep("en", "en", false)).toEqual({});
    expect(accountStep(null, "vi", true)).toEqual({ push: "vi" });
    expect(accountStep(null, "en", false)).toEqual({});
    expect(accountStep("zh", "en", false)).toEqual({});
  });
});
