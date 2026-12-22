import { expect, test } from "@playwright/test";

const ready = (page: import("@playwright/test").Page) =>
  expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });

test("a share link opens the files read-only and copies them into the project", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("");
  await ready(page);
  await page.locator("[data-action=share]").click();
  const url = await page.locator("dialog.share input[name=share-url]").inputValue();
  expect(url).toContain("#share=");
  await page.locator("[data-action=copy-share]").click();
  await expect(page.locator("dialog.share [role=status]")).not.toBeEmpty();

  // The viewer side: a second page opens the same link.
  const viewer = await context.newPage();
  await viewer.goto(url);
  await ready(viewer);
  await expect(viewer.locator(".shared-banner")).toBeVisible();
  await viewer.locator(".monaco-editor textarea").first().focus();
  await viewer.keyboard.type("zzz");
  await expect(viewer.locator(".monaco-editor .view-lines")).not.toContainText("zzz");

  await viewer.locator("[data-action=copy-into-project]").click();
  await expect(viewer.locator(".shared-banner")).toHaveCount(0);
  await ready(viewer);
  // Every shared path existed already, so copies were added with a -2 suffix.
  await expect(viewer.getByRole("button", { name: /-2\.glot$/ }).first()).toBeVisible();
});

test("a damaged share link falls back to the user's project", async ({ page }) => {
  await page.goto("#share=not-a-real-link");
  await ready(page);
  await expect(page.locator(".banner")).toContainText(/damaged|hỏng/);
  await expect(page.locator(".shared-banner")).toHaveCount(0);
});
