import { expect, test } from "@playwright/test";

test("files, bottom panel and chart collapse and come back", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const width = async (sel: string) => (await page.locator(sel).boundingBox())?.width ?? 0;
  const height = async (sel: string) => (await page.locator(sel).boundingBox())?.height ?? 0;
  const editorWidth = await width(".editor-area");

  // Hide the chart from its own bar, then the files from the activity bar.
  await page.locator(".chart-toolbar [data-toggle=chart]").click();
  await expect.poll(() => width(".chart-panel")).toBeLessThan(2);
  await page.locator(".activity [data-toggle=explorer]").click();
  await expect.poll(() => width(".explorer")).toBeLessThan(2);
  expect(await width(".editor-area")).toBeGreaterThan(editorWidth + 400);

  // Collapse the bottom panel; picking a tab opens it again.
  await page.locator(".panel-bar [data-toggle=panel]").click();
  await expect(page.locator(".panel-body")).toBeHidden();
  await expect(page.locator(".panel-tab").first()).toBeVisible();
  await page.locator(".panel-tab[data-view=output]").click();
  await expect(page.locator(".panel-body")).toBeVisible();
  expect(await height(".panel")).toBeGreaterThan(150);

  // The choice is remembered; the activity bar brings the chart back.
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  expect(await width(".chart-panel")).toBeLessThan(2);
  await page.locator(".activity [data-toggle=chart]").click();
  await expect.poll(() => width(".chart-panel")).toBeGreaterThan(300);
  await expect(page.locator(".chart-studies .study-values").first()).toContainText(/\d/, {
    timeout: 20_000,
  });
  await page.locator(".activity [data-toggle=explorer]").click();
  await expect.poll(() => width(".explorer")).toBeGreaterThan(150);
});

test("the editor hides to widen the chart, and borders drag", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
  const chartWidth = (await box(".chart-panel")).width;

  // Drag the editor/chart border 200 px to the left: the chart gets wider.
  const handle = await box(".chart-panel .resize-handle");
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 100, y);
  await page.mouse.move(x - 200, y);
  await page.mouse.up();
  await expect
    .poll(async () => (await box(".chart-panel")).width)
    .toBeGreaterThan(chartWidth + 150);

  // Drag the bottom panel's top edge up: the panel gets taller.
  const panelHeight = (await box(".panel")).height;
  const ph = await box(".panel .resize-handle");
  await page.mouse.move(ph.x + 50, ph.y + ph.height / 2);
  await page.mouse.down();
  await page.mouse.move(ph.x + 50, ph.y - 100);
  await page.mouse.up();
  await expect.poll(async () => (await box(".panel")).height).toBeGreaterThan(panelHeight + 80);

  // The chart's expand button hides the editor; the chart takes the width.
  await page.locator(".chart-toolbar .expand").click();
  await expect.poll(async () => (await box(".center")).width).toBeLessThan(2);
  expect((await box(".chart-panel")).width).toBeGreaterThan(900);
  // Hiding the chart then brings the editor back.
  await page.locator(".chart-toolbar [data-toggle=chart]").click();
  await expect.poll(async () => (await box(".editor-area")).width).toBeGreaterThan(900);
  await page.locator(".activity [data-toggle=chart]").click();
  await expect.poll(async () => (await box(".chart-panel")).width).toBeGreaterThan(300);
});
