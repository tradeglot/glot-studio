import { expect, test, type Page } from "@playwright/test";
import { DOC_END } from "./keys";

const engine = process.env.E2E_ENGINE ?? "mock";

async function open(page: Page) {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

async function typeAtEnd(page: Page, text: string) {
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  await page.keyboard.type(text);
}

test("starts the engine and opens a starter file", async ({ page }) => {
  await open(page);
  await expect(page.locator("[data-status=engine]")).toContainText(
    engine === "mock" ? /0\.0\.0-mock/ : /Engine \d/,
  );
  await expect(page.locator(".file")).toHaveCount(3);
  await expect(page.locator(".tab.active")).toHaveText("ema-cross.glot");
  await expect(page.locator(".view-lines")).toContainText("indicator");
});

test("shows a GLT-E0001 syntax error inline and in Problems, then clears it", async ({ page }) => {
  await open(page);
  await expect(page.locator(".problems")).toContainText(/No problems|Không có lỗi/);
  await typeAtEnd(page, "\nlet = 1");
  const problem = page.locator(".problem.error");
  await expect(problem).toHaveCount(1);
  await expect(problem.locator(".problem-code")).toHaveText("GLT-E0001");
  await expect(page.locator(".monaco-editor .squiggly-error")).toHaveCount(1);
  await expect(page.locator("[data-status=problems]")).toContainText("1");
  for (let i = 0; i < 7; i++) await page.keyboard.press("Backspace");
  await expect(page.locator(".problem")).toHaveCount(0);
});

test("a warning is labeled as one and says the program still runs", async ({ page }) => {
  await open(page);
  await typeAtEnd(page, "\nlet size = lots(1)");
  const warning = page.locator(".problem.warning", { hasText: "GLT-W0301" }).last();
  await expect(warning.locator(".problem-tag")).toContainText(/Warning|Cảnh báo/);
  await expect(page.locator(".problem-head")).toContainText(/still runs|vẫn chạy được/);
  await expect(page.locator(".problem.error")).toHaveCount(0);
});

test("clicking a problem moves the cursor to it", async ({ page }) => {
  await open(page);
  await typeAtEnd(page, "\nlet = 1");
  await page.locator(".monaco-editor .view-lines").click({ position: { x: 5, y: 5 } });
  await page.locator(".problem.error").click();
  await expect(page.locator("[data-status=position]")).toContainText(/(Ln|Dòng) 15/);
});

test("offers completion for built-ins", async ({ page }) => {
  await open(page);
  await typeAtEnd(page, "\nta.s");
  await page.keyboard.press("Control+Space");
  await expect(page.locator(".suggest-widget")).toContainText("ta.sma");
});

test("new files persist across reloads", async ({ page }) => {
  await open(page);
  await page.locator("[data-action=new-file]").click();
  await page.locator("dialog.new-file input[name=path]").fill("src/mine.glot");
  await page.locator("dialog.new-file button[value=create]").click();
  await expect(page.locator(".tab.active")).toHaveText("mine.glot");
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".file")).toHaveCount(4);
});

test("renames a name with F2 and jumps to its definition with F12", async ({ page }) => {
  await open(page);
  await typeAtEnd(page, "\nlet foo = close\nplot(foo)");
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("F12");
  await expect(page.locator("[data-status=position]")).toContainText(/(Ln|Dòng) 15/);
  await page.keyboard.press("F2");
  const input = page.locator(".rename-box input, .rename-input");
  await expect(input).toBeVisible();
  await input.fill("bar");
  await page.keyboard.press("Enter");
  await expect(page.locator(".view-lines")).toContainText("let bar = close");
  await expect(page.locator(".view-lines")).toContainText("plot(bar)");
});

test("the new file wizard starts each kind from a template", async ({ page }) => {
  await open(page);
  await page.locator("[data-action=new-file]").click();
  const dialog = page.locator("dialog.new-file");
  await dialog.locator("input[value=strategy]").check();
  await expect(dialog.locator("input[name=path]")).toHaveValue("src/my-strategy.glot");
  await dialog.locator("input[name=path]").fill("src/ema-cross.glot");
  await dialog.locator("button[value=create]").click();
  await expect(dialog.locator(".dialog-error")).toContainText(/already exists|đã tồn tại/);
  await dialog.locator("input[name=path]").fill("src/my-strategy.glot");
  await dialog.locator("button[value=create]").click();
  await expect(page.locator(".tab.active")).toHaveText("my-strategy.glot");
  await expect(page.locator(".monaco-editor")).toContainText('strategy "My strategy"');
});
