import { expect, test, type Page } from "@playwright/test";

const width = async (page: Page, sel: string) =>
  (await page.locator(sel).boundingBox())?.width ?? 0;

for (const viewport of [
  { width: 1600, height: 900 },
  { width: 1280, height: 800 },
  { width: 900, height: 800 },
]) {
  test(`the chart stays visible with the AI drawer open at ${viewport.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("");
    await page.goto(page.url() + "&ai=mock");
    await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
    await page.locator("[data-action=ai-toggle]").click();
    await expect(page.locator(".ai-drawer")).toBeVisible();
    await expect(page.locator(".chart-panel")).toBeVisible();
    expect(await width(page, ".chart-panel")).toBeGreaterThan(200);
    expect(await width(page, ".ai-drawer")).toBeGreaterThan(250);
  });
}

test("the AI drawer resizes, minimizes to a button and keeps the conversation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("");
  await page.goto(page.url() + "&ai=mock");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await drawer.locator(".ai-input").fill("/explain");
  await drawer.locator("[data-action=ai-send]").click();
  await expect(drawer.locator(".ai-diff")).toBeVisible();

  // Drag the drawer's left edge 100 px to the left: the drawer grows, the editor gives the room.
  const before = await width(page, ".ai-drawer");
  const chartBefore = await width(page, ".chart-panel");
  const editorBefore = await width(page, ".workbench > .center");
  const edge = (await page.locator(".ai-resize").boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x - 100, edge.y + edge.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => width(page, ".ai-drawer")).toBeGreaterThan(before + 80);
  expect(await width(page, ".workbench > .center")).toBeLessThan(editorBefore);
  expect(await width(page, ".chart-panel")).toBeGreaterThan(200);

  // Minimize: the chart takes the room back; the floating button restores the conversation.
  await drawer.locator("[data-action=ai-minimize]").click();
  await expect(drawer).toBeHidden();
  const pill = page.locator("[data-action=ai-restore]");
  await expect(pill).toBeVisible();
  await expect.poll(() => width(page, ".chart-panel")).toBeGreaterThan(chartBefore);
  await pill.click();
  await expect(drawer).toBeVisible();
  await expect(pill).toBeHidden();
  await expect(drawer.locator(".ai-diff")).toBeVisible();
});
