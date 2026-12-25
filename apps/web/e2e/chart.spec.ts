import { expect, test } from "@playwright/test";
import { DOC_END } from "./keys";
import { panelTab } from "./studio-helpers";

test("charts the active indicator on the sample data with attribution", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const legend = page.locator(".glot-chart-legend");
  await expect(page.locator(".chart-studies .study-values").first()).toContainText(/\d/, {
    timeout: 20_000,
  });
  await expect(legend).toContainText(/O \d/);
  await expect(page.locator(".glot-chart-attribution")).toBeVisible();
  await expect(page.locator(".glot-chart-label")).toHaveText(/Sample data|Dữ liệu mẫu/);
  await expect(page.locator(".chart-status")).toHaveText("");
});

test("an error in the file pauses the chart with a hint", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  await page.keyboard.type("\nlet = 1");
  await expect(page.locator(".chart-status")).toContainText(/Fix the errors|Sửa lỗi/, {
    timeout: 10_000,
  });
});

test("imports a TradingView price export and charts the open script on it", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/ema-cross.glot" }).click();
  const rows = ["time,open,high,low,close,Volume"];
  for (let i = 0; i < 120; i++) {
    const c = 100 + Math.sin(i / 8) * 5;
    rows.push(`${1704067200 + i * 3600},${c},${c + 1},${c - 1},${c + 0.5},10`);
  }
  await page.locator("[data-action=import-prices-file]").setInputFiles({
    name: "BINANCE_BTCUSDT, 60.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(rows.join("\n")),
  });
  await expect(page.locator(".chart-data")).toHaveValue("data/binance_btcusdt_60.csv");
  await expect(page.locator(".tabs [aria-selected=true]")).toContainText("ema-cross.glot");
  await expect(page.locator(".chart-legend, .chart-body")).toBeVisible();
});

test("shows program tables on the chart and alert events in the panel", async ({ page }) => {
  test.skip(process.env.E2E_ENGINE === "wasm", "the table and alert come from the mock engine");
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const table = page.locator(".glot-chart-table[data-position=top_right]");
  await expect(table).toBeVisible({ timeout: 20_000 });
  await expect(table).toContainText("Bars");
  await panelTab(page, "alerts");
  const rows = page.locator(".alert-row");
  await expect(rows.first()).toBeVisible();
  await expect(rows.first()).toContainText("Cross up");
  await expect(page.locator(".alerts-note")).toContainText(
    /never places an order|không bao giờ đặt lệnh/,
  );
});

test("reads another symbol's imported prices in data.series", async ({ page }) => {
  test.skip(process.env.E2E_ENGINE !== "wasm", "the mock engine has no data.series");
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const rows = ["time,open,high,low,close,Volume"];
  for (let i = 0; i < 2000; i++) rows.push(`${1704067200 + i * 3600},104,105,103,104.25,1`);
  await page.locator("[data-action=import-prices-file]").setInputFiles({
    name: "TVC_DXY, 60.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(rows.join("\n")),
  });
  await expect(page.locator(".chart-data")).toHaveValue("data/tvc_dxy_60.csv");
  await page.locator(".chart-data").selectOption("data/sample-bars.csv");
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  await page.keyboard.type('\nlet dxy = data.series("TVC:DXY", H4)\nplot(dxy.close, "dxy")');
  await expect(page.locator(".chart-studies")).toContainText("104.25", { timeout: 20_000 });
});
