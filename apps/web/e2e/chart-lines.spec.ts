// Order lines on the chart (C06): a paper position draws entry, stop and target lines; dragging
// the target goes through the gate and updates the positions table; a stop dragged to the wrong
// side snaps back with the gate's reason. Also the market session strip under the chart.
// Mocked feed only; nothing is sent anywhere.
import { expect, test, type Page } from "@playwright/test";
import { openRows, openTrader, placeOrder } from "./paper-helpers";

const chartEl = (page: Page) => page.locator(".chart-panel .glot-chart");

/** Plot-local y of each order line by kind, from the chart's `data-price-lines`. */
async function lineYs(page: Page): Promise<Record<string, number | null>> {
  const raw = (await chartEl(page).getAttribute("data-price-lines")) ?? "";
  const out: Record<string, number | null> = {};
  for (const part of raw.split(";").filter(Boolean)) {
    const [kind, y] = part.split(":").slice(-2);
    out[kind!] = y ? Number(y) : null;
  }
  return out;
}

/** Drags the line at plot-local `fromY` to `toY` with the mouse, in small steps. */
async function drag(page: Page, fromY: number, toY: number): Promise<void> {
  const box = await chartEl(page).locator("canvas").boundingBox();
  if (!box) throw new Error("no chart canvas");
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + fromY);
  await page.mouse.down();
  await page.mouse.move(x, box.y + toY, { steps: 8 });
  await page.mouse.up();
}

async function placeWithLines(page: Page): Promise<Record<string, number | null>> {
  await openTrader(page);
  await placeOrder(page, { sl: "80", tp: "120" });
  await expect(openRows(page)).toHaveCount(1);
  await expect
    .poll(async () => {
      const ys = await lineYs(page);
      return ["entry", "stop", "target"].every((k) => typeof ys[k] === "number");
    })
    .toBe(true);
  return lineYs(page);
}

test("a paper buy with stop and target draws three lines", async ({ page }) => {
  const ys = await placeWithLines(page);
  expect(ys.target!).toBeLessThan(ys.entry!);
  expect(ys.entry!).toBeLessThan(ys.stop!);
});

test("dragging the target changes it in the positions table", async ({ page }) => {
  const ys = await placeWithLines(page);
  const row = openRows(page).first();
  await expect(row.locator(".cell-tp")).toHaveText("120.00");
  await drag(page, ys.target!, ys.target! + 20);
  await expect(row.locator(".cell-tp")).not.toHaveText("120.00");
  const tp = Number((await row.locator(".cell-tp").textContent())!.replace(/,/g, ""));
  expect(tp).toBeLessThan(120);
  expect(tp).toBeGreaterThan(100);
});

test("a stop dragged to the wrong side snaps back with the gate's reason", async ({ page }) => {
  const ys = await placeWithLines(page);
  const row = openRows(page).first();
  await drag(page, ys.stop!, ys.target! + 4);
  await expect(page.locator(".toast").last()).toHaveText(/stop/i);
  await expect(page.locator(".toast").last()).toHaveAttribute("data-kind", "problem");
  await expect(row.locator(".cell-sl")).toHaveText("80.00");
  await expect.poll(async () => (await lineYs(page)).stop).toBe(ys.stop);
});

test("the session strip shows the open sessions in local time and the hint", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T14:00:00Z"));
  await openTrader(page);
  const strip = page.locator(".session-strip");
  await expect(strip).toBeVisible();
  // Overlap of Europe and US; the browser time zone here is the test machine's.
  await expect(strip.locator(".session-badge")).toHaveCount(2);
  await expect(strip.locator(".session-badge").first()).toHaveText(/^Europe \d\d:\d\d–\d\d:\d\d$/);
  await expect(strip.locator(".session-badge").nth(1)).toHaveText(/^US \d\d:\d\d–\d\d:\d\d$/);
  await expect(strip.locator(".session-hint")).toContainText("Drag stop and target on the chart");
});

test.describe("in Vietnam time", () => {
  test.use({ timezoneId: "Asia/Ho_Chi_Minh" });
  test("Europe shows as 15:00–23:00", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-18T10:00:00Z"));
    await openTrader(page);
    await expect(page.locator(".session-badge")).toHaveText(["Europe 15:00–23:00"]);
  });
});
