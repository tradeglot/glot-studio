import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { DOC_END } from "./keys";
import { menuAction } from "./studio-helpers";

const engine = process.env.E2E_ENGINE ?? "mock";

async function open(page: Page, query = "") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(query);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}
const action = (page: Page, name: string) => page.locator(`[data-action="${name}"]`);
const row = (page: Page, path: string) => page.locator(`.study-row[data-path="${path}"]`);
const toast = (page: Page) => page.locator(".toast").last();
const file = (page: Page, path: string) => page.locator(`.file-open[title="${path}"]`);

test("the open file is renamed in place and keeps its text, tab and place on the chart", async ({
  page,
}) => {
  await open(page);
  await action(page, "add-to-chart").click();
  await expect(action(page, "add-to-chart")).toHaveAttribute("aria-pressed", "true");
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  await page.keyboard.type("// mine");

  await action(page, "rename-file").click();
  const input = page.locator(".script-name-input");
  await expect(input).toHaveValue("ema-cross.glot");
  await input.fill("sma-cross-strategy");
  await page.keyboard.press("Enter");
  await expect(page.locator(".script-name-problem")).toContainText("already exists");
  await input.fill("trend");
  await page.keyboard.press("Enter");

  await expect(page.locator(".tab.active")).toHaveText("trend.glot");
  await expect(action(page, "rename-file")).toHaveText("trend.glot");
  await expect(row(page, "src/trend.glot")).toBeVisible();
  await expect(page.locator(".file")).toHaveCount(3);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await file(page, "src/trend.glot").click();
  await expect(page.locator(".view-lines")).toContainText("// mine");
  await expect(file(page, "src/ema-cross.glot")).toHaveCount(0);

  // Esc keeps the name.
  await action(page, "rename-file").click();
  await input.fill("other");
  await page.keyboard.press("Escape");
  await expect(page.locator(".tab.active")).toHaveText("trend.glot");
});

test("Run draws the open file at once, brings the chart back, and says why it cannot", async ({
  page,
}) => {
  await open(page);
  await page.locator(".chart-toolbar [data-toggle=chart]").click();
  await action(page, "run-script").click();
  await expect(toast(page)).toContainText(/ran on [\d,]+ candles/);
  await expect(row(page, "src/ema-cross.glot")).toBeVisible();

  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  await page.keyboard.type("\nlet = 1");
  await expect(page.locator(".problem.error")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(toast(page)).toContainText("fix the errors");
  await expect(page.locator(".panel-tab.active")).toHaveAttribute("data-view", "problems");
});

test("Run on a strategy backtests it on the sample prices without asking", async ({ page }) => {
  await open(page);
  await file(page, "src/sma-cross-strategy.glot").click();
  await action(page, "run-script").click();
  await expect(page.locator(".panel-tab.active")).toHaveAttribute("data-view", "backtest");
  await expect(page.locator(".panel-body")).toContainText(/In-sample/);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("on a live market Run asks for the costs once, then runs on the chart's candles", async ({
  page,
}) => {
  await open(page, `?engine=${engine}&feed=mock`);
  const live = page.locator(".chart-data option[value^='live:']").first();
  await page.locator(".chart-data").selectOption((await live.getAttribute("value"))!);
  await file(page, "src/sma-cross-strategy.glot").click();
  await expect(page.locator(".glot-chart-legend")).toContainText(/C \d/);
  await action(page, "run-script").click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog.locator("[name=dataFile]")).toHaveValue(/^live\//);
  await expect(dialog.locator("[name=symbol]")).not.toHaveValue("TG:SAMPLE:DEMO");
  await dialog.locator("button[value=run]").click();
  await expect(page.locator(".panel-body")).toContainText(/In-sample/);
  await action(page, "run-script").click();
  await expect(action(page, "run-script")).toBeEnabled();
  await expect(page.locator(".panel-body")).toContainText(/In-sample/);
  await expect(dialog).toHaveCount(0);
});

test("Add to chart keeps a script there when another file opens", async ({ page }) => {
  await open(page);
  await file(page, "src/sma-cross-strategy.glot").click();
  await expect(row(page, "src/ema-cross.glot")).toHaveCount(0);
  await file(page, "src/ema-cross.glot").click();
  await action(page, "add-to-chart").click();
  await file(page, "src/sma-cross-strategy.glot").click();
  await expect(page.locator(".study-row")).toHaveCount(2);
  await expect(action(page, "add-to-chart")).toHaveAttribute("aria-pressed", "false");
  await file(page, "src/ema-cross.glot").click();
  await action(page, "add-to-chart").click();
  await file(page, "src/sma-cross-strategy.glot").click();
  await expect(row(page, "src/ema-cross.glot")).toHaveCount(0);
});

test("the editor takes the whole window and gives it back", async ({ page }) => {
  await open(page);
  const width = async () => (await page.locator(".center").boundingBox())!.width;
  const before = await width();
  await action(page, "editor-full").click();
  expect(await width()).toBe(1440);
  await expect(page.locator(".header")).toHaveAttribute("inert", "");
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press("Alt+Enter");
  expect(await width()).toBe(before);
  await page.keyboard.press("Alt+Enter");
  expect(await width()).toBe(1440);
  // Running an indicator goes back to show the chart.
  await page.keyboard.press("F7");
  await expect.poll(width).toBe(before);
  await expect(page.locator(".header")).not.toHaveAttribute("inert", "");
});

test("tabs close, and More copies and formats the file", async ({ page }) => {
  await open(page);
  await menuAction(page, "copy-file");
  await expect(page.locator(".tab.active")).toHaveText("ema-cross-2.glot");
  await page.locator(".tab.active .tab-close").click();
  await expect(page.locator(".tab")).toHaveCount(1);
  await expect(page.locator(".tab.active")).toHaveText("ema-cross.glot");
  await expect(page.locator(".file")).toHaveCount(4);
  await menuAction(page, "commands");
  await expect(page.locator(".quick-input-widget")).toBeVisible();
});

for (const role of ["developer", "trader"]) {
  test(`the camera downloads and copies a picture of the chart (${role})`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript((r) => localStorage.setItem("glot-studio.role", r), role);
    await open(page, `?engine=${engine}&feed=mock`);
    await expect(page.locator(".glot-chart-legend")).toContainText(/C \d/);
    await action(page, "snapshot").click();
    // The menu is a popover: it must take the theme's text color, not the browser's black.
    const text = await page.evaluate(() => getComputedStyle(document.body).color);
    await expect(action(page, "snapshot-download")).toHaveCSS("color", text);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      action(page, "snapshot-download").click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^glot-chart_.+_\d{4}-\d\d-\d\d_\d{4}\.png$/);
    const png = await readFile(await download.path());
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    // Twice the chart's size, plus the line that names it; not one flat color.
    const chart = (await page.locator(".glot-chart").first().boundingBox())!;
    expect(png.readUInt32BE(20)).toBeGreaterThanOrEqual(Math.floor(chart.height * 2));
    // The session row under the Trader chart is not part of the picture.
    expect(png.readUInt32BE(20)).toBeLessThan(chart.height * 2 + 80);
    expect(png.length).toBeGreaterThan(10_000);
    await action(page, "snapshot").click();
    await action(page, "snapshot-copy").click();
    await expect(toast(page)).toContainText("Picture copied");
    const types = await page.evaluate(async () =>
      (await navigator.clipboard.read()).flatMap((i) => i.types),
    );
    expect(types).toContain("image/png");
  });
}
