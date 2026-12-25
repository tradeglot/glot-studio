// Steps through the Studio's folded menus, shared by the specs.
import type { Page } from "@playwright/test";

/** Presses a button of the header's Menu or of the editor's More, opening the menu first. */
export async function menuAction(page: Page, action: string): Promise<void> {
  const button = page.locator(`[data-action="${action}"]`);
  const list = await button.evaluate((b) => b.parentElement!.id);
  if (!(await button.isVisible())) await page.locator(`[aria-controls="${list}"]`).click();
  await button.click();
}

/** Shows a tab of the bottom panel, from the row or from its More menu. */
export async function panelTab(page: Page, id: string): Promise<void> {
  const tab = page.locator(`.panel-tab[data-view^="${id}"]`);
  if (!(await tab.isVisible())) await page.locator(".panel-more").click();
  await tab.click();
}
