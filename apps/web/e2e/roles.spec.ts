import { expect, test } from "@playwright/test";

// The Trader role starts the watchlist and trader bar; `?feed=mock` keeps them offline.
const home = `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`;

test("the role switch sets the layout and each role keeps its own", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const width = async (sel: string) => (await page.locator(sel).boundingBox())?.width ?? 0;

  // Developer is the default: editor and files open; Broker and Partner are not built yet.
  await expect(page.locator("body")).toHaveAttribute("data-role", "developer");
  await expect(page.locator(".role-option[data-role=broker]")).toBeDisabled();
  await expect(page.locator(".role-option[data-role=partner]")).toBeDisabled();
  await expect(page.locator(".mode-paper")).toBeVisible();
  expect(await width(".editor-area")).toBeGreaterThan(200);

  // Trader: the chart takes the screen.
  await page.locator(".role-option[data-role=trader]").click();
  await expect(page.locator(".center")).toBeHidden();
  await expect.poll(() => width(".explorer")).toBeLessThan(2);
  await expect.poll(() => width(".chart-panel")).toBeGreaterThan(900);

  // A change in Trader stays in Trader; Developer comes back as it was. The Trader rail
  // replaces the activity bar, so the editor comes back through the chart's own toggle.
  await expect(page.locator(".activity")).toBeHidden();
  await page.locator(".chart-toolbar [data-toggle=editor]").click();
  await expect(page.locator(".center")).toBeVisible();
  await page.locator(".role-option[data-role=developer]").click();
  await expect(page.locator(".center")).toBeVisible();
  await expect.poll(() => width(".explorer")).toBeGreaterThan(150);
  expect(await width(".chart-panel")).toBeLessThan(900);

  // The role and its layout survive a reload.
  await page.locator(".role-option[data-role=trader]").click();
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator("body")).toHaveAttribute("data-role", "trader");
  await expect(page.locator(".center")).toBeVisible();
  expect(await width(".explorer")).toBeLessThan(2);
});

test("narrow screens pick the role from a menu", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".role-switch")).toBeHidden();
  await page.locator(".role-select").selectOption("trader");
  await expect(page.locator("body")).toHaveAttribute("data-role", "trader");
});
