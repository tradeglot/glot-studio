import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const FOLDER = fileURLToPath(new URL("./fixtures/dev-extension", import.meta.url));
const ID = "test.dev-extension";

async function pick(page: Page, folder: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-action=ext-load-folder]").click();
  await (await chooser).setFiles(folder);
}

async function load(page: Page) {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await page.locator(".explorer-tab[data-pane=extensions]").click();
  await expect(page.locator(".ext-row")).toHaveCount(5);
  await pick(page, FOLDER);
  const consent = page.locator("dialog.ext-consent");
  await expect(consent.locator(".ext-warning")).toBeVisible(); // not reviewed by TradeGlot
  await consent.locator("[data-action=ext-consent-ok]").click();
  const card = page.locator(`.ext-row[data-ext="${ID}"]`);
  await expect(card.locator(".ext-running")).toBeVisible();
  return card;
}

const output = (page: Page) => page.locator('.panel-tab[data-view="output"]');

test("runs a folder from this computer until the page is reloaded", async ({ page }) => {
  const card = await load(page);
  await expect(card.locator(".ext-local")).toBeVisible();

  // The command reads candles, so the chart must have its bars first.
  await expect(page.locator(".glot-chart-legend").first()).toContainText("85.41");

  // Its keybinding runs the command; the range and the denied call follow the API.
  await page.keyboard.press("ControlOrMeta+Alt+p"); // Command on a Mac, as the API says
  await output(page).click();
  await expect(page.locator("#app")).toContainText("range 1 of many, PermissionDenied");

  // The editor's command palette lists it too.
  await page.locator(".monaco-editor").first().click();
  await page.keyboard.press("F1");
  await page.keyboard.type("Dev extension");
  await expect(page.locator(".quick-input-list")).toContainText("Dev extension: Probe");
  await page.keyboard.press("Escape");

  await card.locator("[data-action=ext-toggle]").click();
  await expect(page.locator("#app")).toContainText("goodbye");
  await expect(page.locator(".ext-sandbox")).toHaveCount(0);

  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".explorer-tab[data-pane=extensions]").click();
  await expect(page.locator(".ext-row")).toHaveCount(5);
  await expect(card).toHaveCount(0);
});

test("shows a side panel as an explorer tab and removes it with the extension", async ({
  page,
}) => {
  const card = await load(page);
  const tab = page.locator(`.explorer-tab[data-pane="ext:${ID}:side"]`);
  await tab.click();
  const frame = page.frameLocator(".explorer-pane .ext-panel-frame");
  await expect(frame.getByText("Side panel here")).toBeVisible();
  const bg = () => frame.locator("body").evaluate((b) => getComputedStyle(b).backgroundColor);
  const before = await bg();
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
  });
  await expect.poll(bg).not.toBe(before);
  await page.locator(".explorer-tab[data-pane=extensions]").click();
  await expect(page.locator(".ext-panel-frame")).toHaveCount(0);
  await card.locator("[data-action=ext-uninstall]").click();
  await expect(tab).toHaveCount(0);
});

test("a sandbox cannot navigate itself to a website", async ({ page }) => {
  const asked: string[] = [];
  await page.route("https://leak.example/**", (r) => {
    asked.push(r.request().url());
    return r.fulfill({ body: "" });
  });
  const card = await load(page);
  await card.getByRole("button", { name: "Leave" }).click();
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
});

test("explains what is wrong with a folder", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".explorer-tab[data-pane=extensions]").click();
  await pick(page, fileURLToPath(new URL("./fixtures", import.meta.url)));
  await expect(page.locator(".ext-status")).toContainText("glot-extension.toml is missing");
});
