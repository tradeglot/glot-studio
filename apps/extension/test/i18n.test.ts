import { expect, it } from "vitest";
import { pickLang } from "../src/i18n";
import { en } from "../src/i18n/en";
import { vi } from "../src/i18n/vi";

it("keeps the same placeholders in both languages", () => {
  const names = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  expect(Object.keys(vi)).toEqual(Object.keys(en));
  for (const k of Object.keys(en) as (keyof typeof en)[])
    expect(names(vi[k]), k).toEqual(names(en[k]));
});

it("follows the choice, then the browser, then English", () => {
  expect(pickLang("vi", ["en-US"])).toBe("vi");
  expect(pickLang(null, ["fr-FR", "vi-VN", "en-US"])).toBe("vi");
  expect(pickLang(null, ["fr-FR"])).toBe("en");
});
