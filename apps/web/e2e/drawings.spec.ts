// Drawing tools on the chart: horizontal line, trend line, rectangle and measure drawn by mouse;
// select, move, delete with the Delete key, Esc cancels, drawings kept per symbol and source
// across a reload, Remove all asks first. `?feed=mock` keeps everything offline.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const KEY = "glot-studio.drawings:data/sample-bars.csv";

const open = async (page: Page) => {
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chart-studies .study-values").first()).toContainText(/\d/, {
    timeout: 20_000,
  });
};

type Saved = { kind: string; points: { time: number; price: number }[]; extend?: boolean }[];
const saved = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "[]") as Saved, KEY);

/** Pointer helpers in canvas pixels. */
const onChart = async (page: Page) => {
  const box = (await page.locator(".glot-chart canvas").boundingBox())!;
  const at = (x: number, y: number) => [box.x + x, box.y + y] as const;
  return {
    click: async (x: number, y: number) => page.mouse.click(...at(x, y)),
    drag: async (x1: number, y1: number, x2: number, y2: number) => {
      await page.mouse.move(...at(x1, y1));
      await page.mouse.down();
      await page.mouse.move(...at(x2, y2), { steps: 8 });
      await page.mouse.up();
    },
  };
};

test("draws, selects, moves, deletes and keeps drawings per symbol", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const rail = page.getByRole("toolbar", { name: "Drawing tools" });
  await expect(rail).toBeVisible();
  const tool = (name: string) => rail.getByRole("button", { name, exact: true });
  const chart = await onChart(page);

  // Esc drops a chosen tool.
  await tool("Trend line").click();
  await expect(tool("Trend line")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(tool("Trend line")).toHaveAttribute("aria-pressed", "false");

  // Horizontal line: one click.
  await tool("Horizontal line").click();
  await chart.click(200, 120);
  await expect(rail).toHaveAttribute("data-count", "1");
  await expect(rail).toHaveAttribute("data-selected", "hline");
  await expect(tool("Horizontal line")).toHaveAttribute("aria-pressed", "false");

  // Trend line: press and drag; then extend it right.
  await tool("Trend line").click();
  await chart.drag(300, 260, 460, 180);
  await expect(rail).toHaveAttribute("data-count", "2");
  await expect(rail).toHaveAttribute("data-selected", "trend");
  const extend = rail.getByRole("button", { name: /Extend the selected trend line/ });
  await extend.click();
  await expect(extend).toHaveAttribute("aria-pressed", "true");

  // Rectangle: click, then click the opposite corner.
  await tool("Rectangle").click();
  await chart.click(120, 300);
  await chart.click(220, 380);
  await expect(rail).toHaveAttribute("data-count", "3");
  await expect(rail).toHaveAttribute("data-selected", "rect");

  // Measure: shown, never saved; Esc clears it and the selection.
  await tool("Measure (not saved)").click();
  await chart.drag(520, 340, 600, 300);
  await expect(rail).toHaveAttribute("data-count", "3");
  await page.keyboard.press("Escape");
  await expect(rail).toHaveAttribute("data-selected", "");
  let list = await saved(page);
  expect(list.map((d) => d.kind)).toEqual(["hline", "trend", "rect"]);
  expect(list[1]!.extend).toBe(true);

  // Select the trend line by its middle and drag it right and down.
  const before = list[1]!.points;
  await chart.drag(380, 220, 440, 250);
  await expect(rail).toHaveAttribute("data-selected", "trend");
  await expect
    .poll(async () => (await saved(page))[1]!.points[0]!.time)
    .toBeGreaterThan(before[0]!.time);
  list = await saved(page);
  expect(list[1]!.points[0]!.price).toBeLessThan(before[0]!.price);

  // Delete removes the selected drawing.
  await page.keyboard.press("Delete");
  await expect(rail).toHaveAttribute("data-count", "2");
  expect((await saved(page)).map((d) => d.kind)).toEqual(["hline", "rect"]);

  // Kept after a reload, for this symbol only.
  await open(page);
  await expect(rail).toHaveAttribute("data-count", "2");
  await page.getByRole("combobox", { name: "Data file for the chart" }).selectOption({
    index: 1,
  });
  await expect(rail).toHaveAttribute("data-count", "0");
  await page.getByRole("combobox", { name: "Data file for the chart" }).selectOption({
    value: "data/sample-bars.csv",
  });
  await expect(rail).toHaveAttribute("data-count", "2");

  // Rail is reachable by keyboard and passes axe.
  await tool("Horizontal line").focus();
  await page.keyboard.press("Enter");
  await expect(tool("Horizontal line")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  const axe = await new AxeBuilder({ page }).include(".draw-rail").analyze();
  expect(axe.violations).toEqual([]);

  // Remove all asks first; dismissing keeps them.
  const removeAll = rail.getByRole("button", { name: "Remove all drawings" });
  page.once("dialog", (d) => void d.dismiss());
  await removeAll.click();
  await expect(rail).toHaveAttribute("data-count", "2");
  page.once("dialog", (d) => {
    expect(d.message()).toContain("Remove all 2 drawings");
    void d.accept();
  });
  await removeAll.click();
  await expect(rail).toHaveAttribute("data-count", "0");
  await expect(removeAll).toBeDisabled();
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();
});

test("the trader role shows the rail; phones do not", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.locator(".role-option[data-role=trader]").click();
  const rail = page.getByRole("toolbar", { name: "Drawing tools" });
  await expect(rail).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(rail).toBeHidden();
});
