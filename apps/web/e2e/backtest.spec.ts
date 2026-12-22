import { expect, test } from "@playwright/test";
import { DOC_END } from "./keys";

test("runs a backtest of the starter strategy and shows the report", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await page.locator("[data-action=run-backtest]").click();

  const dialog = page.locator("dialog.dialog[open]");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/70%/);
  await expect(dialog.locator("select[name=dataFile]")).toContainText(/Sample data|Dữ liệu mẫu/);
  await dialog.locator("button[value=run]").click();

  const report = page.locator(".report");
  await expect(report).toBeVisible({ timeout: 20_000 });
  await expect(report.locator(".report-summary thead")).toContainText(/Out-of-sample/);
  await expect(report.locator(".report-footer")).toContainText(
    /Past results do not guarantee future results|Kết quả quá khứ không đảm bảo/,
  );
  await expect(report.locator("[data-run-hash]")).toContainText("sha256:");
  await expect(report.locator(".equity-chart .equity-line")).toBeAttached();
  await expect(report.locator(".equity-chart .equity-dd")).toBeAttached();
  await expect(report.locator(".report-head .badge")).toBeVisible();
  await expect(page.locator(".panel-tab.active")).toHaveAttribute("data-view", "backtest");
});

test("a syntax error stops the run with its GLT code", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  await page.keyboard.type("\nlet = 1");
  await page.locator("[data-action=run-backtest]").click();
  await page.locator("dialog.dialog button[value=run]").click();
  await expect(page.locator(".backtest-error")).toContainText("GLT-E0001");
});

test("analyses run under the report and the report exports as HTML", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await page.locator("[data-action=run-backtest]").click();
  await page.locator("dialog.dialog button[value=run]").click();
  const report = page.locator(".report");
  await expect(report).toBeVisible({ timeout: 20_000 });

  await report.locator("[data-analysis=walkForward]").click();
  const wf = report.locator("[data-analysis-result=walkForward]");
  await expect(wf).toBeVisible({ timeout: 20_000 });
  await expect(wf.locator("tbody tr")).toHaveCount(4);

  await report.locator("[data-analysis=optimize]").click();
  const opt = report.locator("[data-analysis-result=optimize]");
  await expect(opt.locator(".heatmap td.best")).toHaveCount(1, { timeout: 20_000 });
  await expect(opt.locator("[data-best]")).toContainText("fast =");

  await report.locator("[data-analysis=repaint]").click();
  await expect(report.locator("[data-analysis-result=repaint] [data-status=pass]")).toBeVisible({
    timeout: 20_000,
  });

  await report.locator("[data-analysis=monteCarlo]").click();
  const mc = report.locator("[data-analysis-result=monteCarlo]");
  await expect(mc.locator(".mc-histogram")).toHaveCount(2, { timeout: 20_000 });
  await expect(mc.locator("[data-ruin]")).toContainText("%");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    report.locator("[data-action=export-html]").click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/-report\.html$/);
  const fs = await import("node:fs/promises");
  const html = await fs.readFile((await download.path())!, "utf8");
  expect(html).toContain("<!doctype html>");
  expect(html).toContain("--tg-");
  expect(html).toContain("mc-histogram");
  expect(html).toMatch(/Past results do not guarantee future results|Kết quả quá khứ/);
  expect(html).not.toContain("<button");
});
