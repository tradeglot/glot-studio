import { expect, test } from "@playwright/test";
import { SELECT_ALL } from "./keys";
import { panelTab } from "./studio-helpers";

const SOURCE = `glot 0.3

indicator "t"

plot(close, "c")

test "adds up" {
    expect(1 + 1 == 2)
}

test "is wrong" {
    expect(false, "on purpose")
}
`;

test("lists the test blocks of the file, runs them and jumps to a failure", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=new-file]").click();
  await page.locator("dialog.new-file input[name=path]").fill("src/checks.glot");
  await page.locator("dialog.new-file button[value=create]").click();
  await expect(page.locator(".tab.active")).toHaveText("checks.glot");
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(SELECT_ALL);
  await page.keyboard.insertText(SOURCE);

  await panelTab(page, "tests");
  const rows = page.locator(".test-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveClass(/none/);

  await page.locator("[data-action=run-tests]").click();
  await expect(page.locator('.test-row[data-test="adds up"]')).toHaveClass(/pass/);
  const bad = page.locator('.test-row[data-test="is wrong"]');
  await expect(bad).toHaveClass(/fail/);
  await expect(bad.locator(".test-failure")).toContainText(/Line 12|Dòng 12/);
  await expect(page.locator('.panel-tab[data-view="tests"]')).toContainText("1");

  await bad.locator(".test-failure").click();
  await expect(page.locator("[data-status=position]")).toContainText(/(Ln|Dòng) 12/);
});
