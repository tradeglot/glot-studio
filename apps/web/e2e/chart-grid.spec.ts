// Several timeframes at once. `?feed=mock` keeps everything offline.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const open = async (page: Page, query = "") => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock${query}`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chart-studies .study-values").first()).toContainText(/\d/, {
    timeout: 20_000,
  });
};
const choose = async (page: Page, name: RegExp) => {
  await page.getByRole("button", { name: "Charts at once" }).click();
  await page.getByRole("button", { name }).click();
};

test("four charts follow the live symbol, each on its own timeframe", async ({ page }) => {
  await open(page, "&chart=live");
  await page.locator(".role-option[data-role=trader]").click();
  await choose(page, /^4 charts/);
  const cells = page.locator(".grid-cell");
  await expect(cells).toHaveCount(3);
  await expect(page.locator(".grid-tf")).toHaveCount(3);
  for (const [i, tf] of ["M15", "H1", "H4"].entries()) {
    await expect(cells.nth(i).locator(".grid-tf")).toHaveValue(tf);
    await expect(cells.nth(i).locator("canvas")).toHaveAttribute("aria-label", /^300 bars, Live/);
  }
  // The crosshair moves on every chart: the legend of another chart leaves its last candle.
  const legend = cells.nth(1).locator(".glot-chart-legend");
  const main = (await page.locator(".chart-body > .glot-chart canvas").boundingBox())!;
  await page.mouse.move(main.x + main.width - 90, main.y + 60);
  const before = await legend.textContent();
  await page.mouse.move(main.x + 60, main.y + 60, { steps: 4 });
  await expect(legend).not.toHaveText(before!);

  // A cell trades places with the main chart.
  await cells.nth(1).getByRole("button", { name: "Show H1 in the main chart" }).click();
  await expect(page.locator(".chart-tf")).toHaveValue("H1");
  await expect(cells.nth(1).locator(".grid-tf")).toHaveValue("M1");

  const axe = await new AxeBuilder({ page }).include(".chart-body").analyze();
  expect(axe.violations).toEqual([]);

  // Kept after a reload; one chart again removes the others.
  await page.reload();
  await expect(cells).toHaveCount(3);
  await expect(cells.nth(1).locator(".grid-tf")).toHaveValue("M1");
  await choose(page, /^1 chart/);
  await expect(cells).toHaveCount(0);
});

test("a price file is joined into longer candles, and drawings move together", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Escape");
  await page.locator(".glot-chart-legend").click({ force: true });
  await page.keyboard.press("/");
  await page.getByRole("combobox", { name: "Chart command" }).fill("2 charts");
  await page.keyboard.press("Enter");
  const cell = page.locator(".grid-cell");
  await expect(cell).toHaveCount(1);
  await cell.locator(".grid-tf").selectOption("D1");
  const bars = async (at: string) =>
    Number(/^\d+/.exec((await page.locator(at).getAttribute("aria-label")) ?? "")?.[0]);
  await expect.poll(() => bars(".grid-cell canvas")).toBeGreaterThan(0);
  expect(await bars(".grid-cell canvas")).toBeLessThan(
    await bars(".chart-body > .glot-chart canvas"),
  );
  await expect(cell.getByRole("button")).toHaveCount(0);

  // A level drawn on the main chart can be selected on the other one, and Delete removes it.
  const rail = page.getByRole("toolbar", { name: "Drawing tools" });
  const canvas = (await cell.locator("canvas").boundingBox())!;
  const main = (await page.locator(".chart-body > .glot-chart canvas").boundingBox())!;
  await rail.getByRole("button", { name: "Horizontal line" }).click();
  await page.mouse.click(main.x + 150, main.y + main.height / 2);
  await expect(rail).toHaveAttribute("data-count", "1");
  await page.keyboard.press("Escape");
  await expect(rail).toHaveAttribute("data-selected", "");
  // The two price scales differ, so look for the line down the other chart.
  for (let y = 10; y < canvas.height - 30; y += 8) {
    await page.mouse.click(canvas.x + 40, canvas.y + y);
    if ((await rail.getAttribute("data-selected")) === "hline") break;
  }
  await expect(rail).toHaveAttribute("data-selected", "hline");
  await page.keyboard.press("Delete");
  await expect(rail).toHaveAttribute("data-count", "0");

  // Candles shorter than the file's own cannot be made.
  await cell.locator(".grid-tf").selectOption("M1");
  const short = await bars(".grid-cell canvas");
  if (short === 0) await expect(cell.locator(".grid-note")).toContainText("longer than M1");
});
