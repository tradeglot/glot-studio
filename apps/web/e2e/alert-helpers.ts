// Shared steps for the price alert and inbox specs. The clock is fixed (timers keep running), so
// the mocked feed (`packages/data-feed/src/mock-net.ts`) stays in one minute: every quote is the
// minute's close plus a bump of 0.00 to 0.09 that climbs by 0.01 every 0.4 s and wraps. A level
// just above the close is therefore crossed downward once every 4 s, a scripted quote stream.
import { expect, type Page } from "@playwright/test";

/** 2026-12-18 10:00:10 UTC: ten seconds into a minute, well before the next. */
export const FIXED = Date.UTC(2026, 11, 18, 10, 0, 10);

/** The mocked feed's close for the minute holding `t` (same formula as `mock-net.ts`). */
export function mockClose(t: number): number {
  const i = Math.floor(t / 60_000);
  return Number((100 + Math.sin(i / 7) * 3 + (i % 5) * 0.1).toFixed(2));
}

export const alertsPane = (page: Page) => page.locator("#assistant-pane-alerts");

/** Fixes the page clock; call before `page.goto`. */
export async function fixClock(page: Page): Promise<void> {
  await page.clock.setFixedTime(FIXED);
}

/**
 * Sets a "crosses below" alert at close + 0.005 on the chart's market from the Alerts tab.
 * Retries when the quote at that moment is already under the level (the form refuses it).
 */
export async function setBelowAlert(page: Page, repeat: boolean): Promise<string> {
  const level = (mockClose(FIXED) + 0.005).toFixed(3);
  const pane = alertsPane(page);
  await expect(pane.locator(".alerts-now")).toContainText(/\d/, { timeout: 15_000 });
  if (repeat) await pane.locator("#alert-repeat").check();
  for (let i = 0; i < 6; i++) {
    await pane.locator("#alert-price").fill(level);
    await pane.locator("#alert-cond").selectOption("below");
    await pane.locator(".alerts-save").click();
    if ((await pane.locator(".alerts-row").count()) > 0) return level;
    await page.waitForTimeout(450);
  }
  throw new Error("the alert form kept refusing the level");
}
