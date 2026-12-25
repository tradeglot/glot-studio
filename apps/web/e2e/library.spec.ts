import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fakeLibrary, OPEN_SOURCE, type Library } from "./library-helpers";
import { menuAction } from "./studio-helpers";

let lib: Library;
test.beforeEach(async ({ page }) => {
  lib = await fakeLibrary(page);
});

async function open(page: Page, path = "") {
  await page.goto(path);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

async function openLibrary(page: Page) {
  await open(page);
  await page.locator("[data-action=library]").click();
  const dialog = page.locator("dialog.dialog-library");
  await dialog.locator("[data-tab=explore]").click();
  await expect(dialog.locator(".library-card")).toHaveCount(3);
  return dialog;
}

const axe = async (page: Page) => {
  const r = await new AxeBuilder({ page })
    .include("dialog[open]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
};

test("finds an open script, shows its code and copies it into the project", async ({ page }) => {
  const dialog = await openLibrary(page);
  await axe(page);
  await dialog.locator("input[name=library-search]").fill("ema");
  await expect(dialog.locator(".library-card")).toHaveCount(1);
  await dialog.locator('.library-card[data-script="ann/ema-ribbon"]').click();
  const article = dialog.locator(".library-page");
  await expect(article).toContainText("License: MPL-2.0");
  await expect(article.locator("[data-action=library-add]")).toHaveCount(0);
  await article.locator("[data-action=library-code]").click();
  await expect(article.locator(".library-code")).toHaveText(OPEN_SOURCE);
  await axe(page);
  await article.locator("[data-action=library-copy]").click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".tabs")).toContainText("ema-ribbon.glot");
  await expect(page.locator(".monaco-editor").first()).toContainText("Forked from ann/ema-ribbon");
});

test("runs a hidden script on the chart with its own inputs and no code", async ({ page }) => {
  const dialog = await openLibrary(page);
  await dialog.locator('.library-card[data-script="bob/quiet-trend"]').click();
  await expect(dialog.locator(".library-page")).toContainText("The code is hidden");
  await expect(dialog.locator("[data-action=library-code]")).toHaveCount(0);
  await axe(page);
  await dialog.locator("input[name=input-length]").fill("30");
  await dialog.locator("[data-action=library-add]").click();
  // Beside the chart the page stays open, now with the way to take the script off again.
  await expect(dialog.locator("[data-action=library-remove]")).toBeVisible();
  const row = page.locator('.study-row[data-path="library:bob/quiet-trend"]');
  await expect(row).toContainText("Quiet trend");
  await expect(row.locator(".study-values")).not.toBeEmpty();
  expect(lib.runs[0]).toMatchObject({ inputs: { length: 30 }, profile: { costs: "none" } });

  // Its settings open the page again, with the inputs in use; the code button is not there.
  await row.hover();
  await expect(row.getByRole("button", { name: "View code" })).toHaveCount(0);
  await row.getByRole("button", { name: "Inputs and script page" }).click();
  await expect(dialog.locator("input[name=input-length]")).toHaveValue("30");
  await dialog.locator("[data-action=library-remove]").click();
  await expect(row).toHaveCount(0);
});

test("ready-made examples go on the chart beside the library, or open as code", async ({
  page,
}) => {
  await open(page);
  await page.locator("[data-action=library]").click();
  const library = page.locator("dialog.dialog-library");
  await expect(library.locator(".library-sample").first()).toBeVisible();
  await axe(page);
  await library.locator("input[name=sample-search]").fill("macd");

  // The info button explains the example; Back returns to the same search.
  await library.locator("[data-sample=macd] [data-action=sample-details]").click();
  const details = library.locator(".sample-page");
  await expect(details).toContainText("The MACD line is the 12-bar EMA of the close");
  await expect(details.locator(".sample-inputs")).toContainText("12");
  await axe(page);
  await library.locator("[data-action=library-back]").click();
  await expect(library.locator("input[name=sample-search]")).toHaveValue("macd");
  await expect(library.locator("[data-sample=macd] [data-action=sample-details]")).toBeFocused();

  await library.locator("[data-sample=macd] [data-action=sample-add]").click();
  await expect(library.locator(".library-status")).toContainText("on the chart");
  await expect(library).toBeVisible();
  await expect(page.locator(".chart-panel")).toBeVisible();
  await expect(page.locator('.study-row[data-path="src/macd.glot"]')).toBeVisible();
  await expect(page.locator(".file-list")).toContainText("src/macd.glot");

  // The rail's Code puts the library away; opening an example shows it in the editor.
  await page.locator(".activity [data-toggle=editor]").click();
  await expect(library).toHaveCount(0);
  await expect(page.locator(".editor-area")).toBeVisible();
  await page.locator("[data-action=library]").click();
  await library.locator("[data-sample=macd] [data-action=sample-open]").click();
  await expect(library).toHaveCount(0);
  await expect(page.locator(".tabs")).toContainText("macd.glot");

  // Esc closes it as well, and the Trader role has no library of its own.
  await page.locator("[data-action=library]").click();
  await library.locator("input[name=sample-search]").press("Escape");
  await expect(library).toHaveCount(0);
  await page.locator(".role-option[data-role=trader]").click();
  await expect(page.locator("[data-action=library]")).toBeHidden();
});

test("a hidden strategy asks for costs and opens its report", async ({ page }) => {
  await open(page, "?engine=mock&script=bob/quiet-cross");
  const dialog = page.locator("dialog.dialog-library");
  await dialog.locator("input[name=commissionPct]").fill("0.1");
  await dialog.locator("[data-action=library-add]").click();
  await expect(page.locator(".backtest .report")).toContainText("Quiet cross");
  await expect(page.locator(".backtest .risk")).toBeVisible();
  expect(lib.runs[0]!.profile).toMatchObject({ commissionPct: 0.1, capital: 10000 });
});

test("publishes the open file: public name, rights, then the page with a link", async ({
  page,
}) => {
  await open(page);
  await menuAction(page, "library-publish");
  const dialog = page.locator("dialog.dialog-library");
  await dialog.locator("input[name=public-name]").fill("cat");
  await dialog.locator("[data-action=library-save-name]").click();
  await expect(dialog.locator("input[name=script-title]")).toHaveValue("EMA cross");
  await axe(page);
  await dialog.locator("input[value=invite-only]").check();
  await expect(dialog.locator("select[name=script-license]")).toBeHidden();
  await dialog.locator("[data-action=library-publish-go]").click();
  expect(lib.published).toHaveLength(0); // the rights box is required
  await dialog.locator("input[name=script-rights]").check();
  await dialog.locator("[data-action=library-publish-go]").click();
  await expect(dialog.locator(".library-status").first()).toContainText("Published.");
  expect(lib.published[0]).toMatchObject({ visibility: "invite-only", rights: true });
  expect(String(lib.published[0]!.source)).toContain('indicator "EMA cross"');

  await dialog.locator("input[name=invite-who]").fill("dan@example.com");
  await dialog.locator("[data-action=library-invite]").click();
  await expect(dialog.locator(".library-invites li")).toContainText("dan@example.com");
  await axe(page);
  await dialog.getByRole("button", { name: "Remove dan@example.com" }).click();
  await expect(dialog.locator(".library-invites li")).toContainText("Nobody is invited yet.");
});

test("signed out: browsing works, using a hidden script asks to sign in", async ({ page }) => {
  lib.signedIn = false;
  const dialog = await openLibrary(page);
  await dialog.locator('.library-card[data-script="bob/quiet-trend"]').click();
  await dialog.locator("[data-action=library-add]").click();
  await expect(dialog.getByRole("alert")).toContainText("Sign in");
  await expect(dialog.locator("[data-action=library-sign-in]")).toBeVisible();
  await expect(page.locator('.study-row[data-path^="library:"]')).toHaveCount(0);
});

test("fills the screen on a phone without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "?engine=mock&script=bob/quiet-cross");
  const dialog = page.locator("dialog.dialog-library");
  await expect(dialog.locator("[data-action=library-add]")).toBeVisible();
  const over = await dialog
    .locator(".library-body")
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});
