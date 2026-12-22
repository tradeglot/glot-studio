import { describe, expect, it } from "vitest";
import { appLink, openedFromApp } from "../src/ui/app-back";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; K) Chrome/143.0.0.0 Mobile Safari/537.36";

describe("way back to the phone app", () => {
  it("shows only in an Android browser that the app opened, for the whole tab", () => {
    expect(openedFromApp("?from=app", ANDROID, null)).toBe(true);
    expect(openedFromApp("", ANDROID, "1")).toBe(true);
    expect(openedFromApp("", ANDROID, null)).toBe(false);
    expect(openedFromApp("?from=mail", ANDROID, null)).toBe(false);
    expect(openedFromApp("?from=app", "Mozilla/5.0 (Macintosh)", "1")).toBe(false);
  });

  it("opens the app, or stays in the Studio without it", () => {
    const link = appLink("https://studio.example/");
    expect(link).toMatch(/^intent:\/\/back#Intent;scheme=glottrader;package=com\.tradeglot\.app;/);
    expect(link).toContain("S.browser_fallback_url=https%3A%2F%2Fstudio.example%2F;end");
  });
});
