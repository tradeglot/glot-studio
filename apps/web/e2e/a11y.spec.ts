// G4 accessibility (design §7): WCAG 2.2 AA rules from axe-core on the Studio, dark and light.
// Monaco's own editor surface is excluded: it is checked by Monaco's maintainers and its
// generated markup is outside this app.
import AxeBuilder from "@axe-core/playwright";
import { menuAction } from "./studio-helpers";
import { expect, test } from "@playwright/test";

for (const theme of ["dark", "light"] as const) {
  test(`studio has no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await page.goto("");
    await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
    const r = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .exclude(".monaco-editor")
      .exclude(".glot-chart canvas")
      .analyze();
    const found = r.violations.map(
      (v) =>
        `${v.id}: ${v.nodes
          .slice(0, 4)
          .map((n) => n.target.join(" "))
          .join(" | ")}`,
    );
    expect(found).toEqual([]);
  });
}

test("dialogs have no WCAG AA violations", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const found: string[] = [];
  for (const action of ["settings", "new-file", "share", "pack", "git"]) {
    await menuAction(page, action);
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    const r = await new AxeBuilder({ page })
      .include("dialog[open]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    for (const v of r.violations) {
      found.push(`${action} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  expect(found).toEqual([]);
});
