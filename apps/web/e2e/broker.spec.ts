// The Broker workspace preview: opened by its address, on made-up data, and gone when left.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const home = `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`;
const SECTIONS = [
  "overview",
  "clients",
  "risk",
  "products",
  "integrations",
  "reports",
  "profile",
] as const;

async function open(page: Page, section = ""): Promise<void> {
  await page.goto(`${home}#broker${section && `/${section}`}`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

test("the address opens it, the role switch then offers it, and leaving takes it away", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator(".role-option")).toHaveCount(3);
  // Followed inside an open Studio, the link starts it again in the preview.
  await page.evaluate(() => (location.hash = "#broker/risk"));
  await expect(page.locator("body")).toHaveAttribute("data-role", "broker");
  await expect(page.locator(".role-option")).toHaveCount(4);
  await expect(page.locator("[data-broker=risk]")).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".bk-demo")).toContainText("Sample data");

  // Another role covers nothing and a reload stays there; the preview is one press away.
  await page.locator(".role-option[data-role=developer]").click();
  await expect(page.locator(".broker-host")).toBeHidden();
  await expect(page.locator(".editor-area")).toBeVisible();
  await page.reload();
  await expect(page.locator("body")).toHaveAttribute("data-role", "developer");
  await page.locator(".role-option[data-role=broker]").click();
  await expect(page.locator(".broker-view")).toBeVisible();

  await page.locator("[data-action=broker-leave]").click();
  await expect(page.locator("body")).toHaveAttribute("data-role", "trader");
  await expect(page.locator(".role-option")).toHaveCount(3);
  expect(page.url()).not.toContain("#broker");
});

test("a person sends the notice the assistant drafts, and the lists follow", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const todo = page.locator(".bk-todo");
  await expect(todo).toContainText("#20418");
  await todo.locator("li", { hasText: "#20418" }).getByRole("button").click();
  await expect(todo).toContainText("#20418");
  await page.locator("[data-send='20418']").click();
  await expect(todo).not.toContainText("#20418");
  await expect(page.locator(".bk-draft")).toContainText("no one received it");
  await page.locator("[data-broker=reports]").click();
  await expect(page.locator(".bk-table tbody tr").first()).toContainText("#20418");
  await page.goBack();
  await expect(page.locator("[data-broker=overview]")).toHaveAttribute("aria-current", "page");
});

test("alert levels, filters, brand and reports work", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "risk");
  const row = page.locator("tr", { has: page.locator("[data-level=XAUUSD]") });
  await expect(row).toContainText("Reached");
  await page.locator("[data-level=XAUUSD]").fill("150");
  await page.keyboard.press("Tab");
  await expect(row).toContainText("Under");
  await expect(page.locator("[data-level=EURUSD]")).toBeFocused();
  await page.locator("[data-level=XAUUSD]").fill("-3");
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-level=XAUUSD]")).toHaveValue("150.0");

  await page.locator("[data-broker=clients]").click();
  await page.locator("[data-filter=margin]").click();
  await expect(page.locator(".bk-table tbody tr")).toHaveCount(3);
  await page.locator("[data-account='20702']").click();
  await expect(page.locator(".bk-detail")).toContainText("148%");
  await page.locator("[data-search=clients]").fill("99999");
  await expect(page.locator(".bk-split")).toContainText("No account matches");

  await page.locator("[data-broker=profile]").click();
  await page.locator("[data-brand=name]").fill("Harbor <b>FX</b>");
  await expect(page.locator(".bk-brand-bar")).toContainText("Harbor <b>FX</b>");

  await page.locator("[data-broker=reports]").click();
  const file = page.waitForEvent("download");
  await page.locator("[data-report=net]").click();
  expect((await file).suggestedFilename()).toBe("sample-net-position.csv");
});

for (const theme of ["dark", "light"] as const) {
  test(`every section fits and has no WCAG AA violations (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript((th) => {
      localStorage.setItem("glot-studio.theme", th);
      localStorage.setItem("glot-studio.lang", th === "dark" ? "vi" : "en");
    }, theme);
    const width = theme === "dark" ? 1440 : 1024;
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const found: string[] = [];
    for (const id of SECTIONS) {
      await page.locator(`[data-broker=${id}]`).click();
      const wide = await page.locator(".bk-main").evaluate((el) => el.scrollWidth - el.clientWidth);
      if (wide > 1) found.push(`${id}: ${wide}px too wide`);
      const r = await new AxeBuilder({ page })
        .include(".broker-view")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      for (const v of r.violations)
        found.push(`${id} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
    }
    expect(found).toEqual([]);
  });
}

test("on a narrow window the assistant covers the section and can be closed", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await open(page, "risk");
  const column = page.locator(".bk-assistant");
  await expect(column).toBeHidden();
  await page.locator("[data-action=broker-assistant]").click();
  await expect(column).toBeVisible();
  await page.locator("[data-action=broker-assistant-close]").click();
  await expect(column).toBeHidden();
  await expect(page.locator("[data-action=broker-assistant]")).toBeFocused();
});

test("a phone says to open it on a computer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.locator(".toast")).toContainText("computer");
  await expect(page.locator("body")).toHaveAttribute("data-role", "developer");
  await expect(page.locator(".phone-tab").first()).toBeVisible();
});
