import { expect, test } from "@playwright/test";
import { menuAction } from "./studio-helpers";

const PINE =
  '//@version=5\nindicator("Demo SMA")\nlen = input.int(14, "Length")\navg = ta.sma(close, len)\nplot(avg)\nalertcondition(avg > 0)';

// With the real engine, convert/* goes to the conversion service over HTTP ;
// the test answers it with a canned ConvertResult. The mock engine uses the mock converter.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/engine", (route) =>
    route.fulfill({
      json: {
        jsonrpc: "2.0",
        id: 1,
        result: {
          glot: 'glot 0.3\n\nindicator "Demo SMA"\n\ninput len = 14\nlet avg = ta.sma(close, len)\nplot(avg)\n',
          reportId: "conv-pine-test",
          summary: {
            converted: 4,
            warnings: 0,
            notConverted: 1,
            compatUsed: [],
            aiAssistedLines: 0,
          },
          lineMap: [[6, 7]],
          items: [{ line: 6, code: "GLT-W1301", severity: "warning", message: "not converted" }],
        },
      },
    }),
  );
});

test("imports a pasted Pine script after a side-by-side review", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await menuAction(page, "import-pine");
  const dialog = page.locator("dialog.dialog[open]");
  await expect(dialog).toBeVisible();
  await dialog.locator("textarea[name=source]").fill(PINE);
  await expect(dialog.locator("[data-detected]")).toHaveAttribute("data-detected", "pine");
  await dialog.locator("button[value=convert]").click();

  const review = page.locator("dialog.dialog-review");
  await expect(review).toBeVisible();
  await expect(review.locator("[data-side=source] li")).toHaveCount(6);
  await review.locator(".problem").first().click();
  await expect(review.locator("[data-side=source] li.line-picked")).toHaveAttribute(
    "data-line",
    "6",
  );
  await expect(review.locator("[data-side=glot] li.line-picked")).toBeAttached();
  await review.locator("button[value=accept]").click();

  await expect(page.locator(".panel-tab.active")).toHaveAttribute("data-view", "convert");
  const view = page.locator(".convert");
  await expect(view.locator("[data-state=done]")).toContainText("src/demo_sma.glot");
  await expect(view.locator(".problem")).toContainText("GLT-W1301");
  await expect(page.getByRole("button", { name: "demo_sma.glot" }).first()).toBeVisible();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText('indicator "Demo SMA"');
});

test("detects MQL5 and adds nothing when the review is discarded", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await menuAction(page, "import-pine");
  const dialog = page.locator("dialog.dialog[open]");
  await dialog
    .locator("textarea[name=source]")
    .fill('#property description "Demo MQL"\ninput int InpPeriod = 14;\nvoid OnTick() {}');
  await expect(dialog.locator("[data-detected]")).toHaveAttribute("data-detected", "mql5");
  await dialog.locator("button[value=convert]").click();
  const review = page.locator("dialog.dialog-review");
  await expect(review).toBeVisible();
  await review.locator("button[value=discard]").click();
  await expect(page.locator(".convert [data-state=discarded]")).toBeVisible();
  await expect(page.getByRole("button", { name: "demo_mql.glot" })).toHaveCount(0);
});
