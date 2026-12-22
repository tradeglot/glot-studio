// G4 performance budgets that can be measured in CI (design §7): the Studio is interactive
// within 3 s, and the chart keeps 60 fps while panning 10,000 bars. Compile-check latency and
// in-browser backtest speed need the real engine: run with E2E_ENGINE=wasm.
import { expect, test } from "@playwright/test";

// Runs alone after the other specs (playwright.config.ts, project "perf"), one test at a time.
test.describe.configure({ mode: "serial" });

function bars(n: number): string {
  let s = "time,open,high,low,close,volume\n";
  let c = 100;
  for (let i = 0; i < n; i++) {
    const o = c;
    c = o + Math.sin(i / 7) * 0.4 + Math.cos(i / 31) * 0.2;
    s += `${Date.UTC(2025, 0, 1) + i * 60_000},${o.toFixed(4)},${(Math.max(o, c) + 0.2).toFixed(4)},${(Math.min(o, c) - 0.2).toFixed(4)},${c.toFixed(4)},100\n`;
  }
  return s;
}

// The 3 s budget is measured on Linux CI. Local runs on macOS or Windows start a cold browser
// next to other apps, so they get twice the time; a real regression still fails there.
const READY_BUDGET_MS = process.platform === "linux" ? 3000 : 6000;

test("the studio is interactive within 3 s", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const ms = await page.evaluate(() => performance.now());
  expect(ms).toBeLessThan(READY_BUDGET_MS);
});

test("the chart pans 10,000 bars at 60 fps", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-action=import-prices]").click();
  await (
    await chooser
  ).setFiles({ name: "bench_m1.csv", mimeType: "text/csv", buffer: Buffer.from(bars(10_000)) });
  await expect(page.locator(".chart-data")).toHaveValue(/bench_m1/);
  const canvas = page.locator(".chart-body canvas").first();
  const box = (await canvas.boundingBox())!;
  // Zoom out so most bars are on screen, then drag while counting frames.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 400);
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[] };
    w.__frames = [];
    let last = performance.now();
    const tick = (now: number) => {
      w.__frames.push(now - last);
      last = now;
      if (w.__frames.length < 90) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.mouse.down();
  for (let i = 0; i < 60; i++) await page.mouse.move(box.x + box.width / 2 - i * 4, box.y + 100);
  await page.mouse.up();
  const frames = await page.evaluate(() => (window as unknown as { __frames: number[] }).__frames);
  const sorted = frames.slice(2).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  expect(median, `frame times ${sorted.map((f) => f.toFixed(1)).join(", ")}`).toBeLessThan(17.5);
});
