import { expect, test } from "@playwright/test";
import { menuAction } from "./studio-helpers";

test("packs the open file as a signed .glotpkg and opens it again", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await menuAction(page, "pack");
  await page.locator("dialog.pack input[name=pkg-name]").fill("me/sma-cross");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-action=pack-save]").click(),
  ]);
  expect(download.suggestedFilename()).toBe("me-sma-cross-0.1.0.glotpkg");
  await expect(page.locator("dialog.pack .pkg-result")).toContainText(/sha256:/);
  const file = await download.path();
  await page.locator("dialog.pack button[value=close]").click();

  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-action=open-package]").click();
  await (await chooser).setFiles(file!);
  const opened = page.locator("dialog.opened-package");
  await expect(opened).toContainText("me/sma-cross 0.1.0");
  await expect(opened.locator(".pkg-signed")).toBeVisible();
  await opened.locator("[data-action=package-add]").click();
  await expect(page.getByRole("button", { name: "src/sma-cross-strategy-2.glot" })).toBeVisible();
});

test("a damaged package is refused with the reason", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-action=open-package]").click();
  await (
    await chooser
  ).setFiles({
    name: "broken.glotpkg",
    mimeType: "application/zip",
    buffer: Buffer.from("not a zip at all"),
  });
  await expect(page.locator(".banner")).toContainText("broken.glotpkg");
});
