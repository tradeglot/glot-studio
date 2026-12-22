// Trader shell: the seven-section rail in place of the activity bar, hash and saved section,
// Alt+1…7, honest signed-out sections, and the paper account chip with its menu (real money disabled).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const home = `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`;
const ready = (page: Page) =>
  expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });

const me = (user: unknown) => ({
  user,
  providers: ["github"],
  signInOrigin: "https://id.tradeglot.com",
  aiLimits: { anon: 10 },
});
const ADA = {
  id: "u1",
  email: "ada@example.com",
  displayName: "Ada",
  avatarUrl: null,
  tier: "free",
};

/** Starts in the Trader role with the account endpoints mocked; no live host is reached. */
async function asTrader(page: Page, user: unknown = null, country: string | null = null) {
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.route("**/api/me", (r) => r.fulfill({ json: me(user) }));
  await page.route("**/api/account/connections", (r) =>
    r.fulfill({
      json: {
        venues: [
          { venue: "binance", name: "Binance", kind: "api_key", connected: true },
          { venue: "coinbase", name: "Coinbase", kind: "oauth", connected: false },
        ],
      },
    }),
  );
  await page.route("**/api/account/profile", (r) => r.fulfill({ json: { country } }));
  await page.route("https://id.tradeglot.com/**", (r) =>
    r.fulfill({
      json: { country, realA01: false, realA2: false, realA3: false },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await ready(page);
}

const rail = (page: Page) => page.locator("nav.trader-rail");

test("the rail has seven sections; switching changes the address and the content", async ({
  page,
}) => {
  await asTrader(page);
  await expect(page.locator(".activity")).toBeHidden();
  const items = rail(page).locator(".trader-rail-item");
  await expect(items).toHaveText([
    "Trade",
    "Markets",
    "Portfolio",
    "Alerts",
    "Automation",
    "Assistant",
    "Account",
  ]);
  await expect(items.first()).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".chart-panel")).toBeVisible();

  await items.nth(4).click();
  await expect(page).toHaveURL(/#trade\/auto$/);
  await expect(items.nth(4)).toHaveAttribute("aria-current", "page");
  await expect(items.first()).not.toHaveAttribute("aria-current", "page");
  const empty = page.locator("[data-empty=auto]");
  await expect(empty).toBeVisible();
  // Signed out, Automation says what it needs (server-run paper sessions need TradeGlot ID).
  await expect(empty).toContainText("Sign in to turn on a paper bot");
  await expect(page.locator(".chart-panel")).toBeHidden();

  // The section survives a reload, from the address and from storage.
  await page.reload();
  await ready(page);
  await expect(page.locator("[data-empty=auto]")).toBeVisible();
  await page.goto(home);
  await ready(page);
  await expect(rail(page).locator("[data-section=auto]")).toHaveAttribute("aria-current", "page");

  // Alt+6 opens the Assistant (its own view); Alt+5 Automation, Alt+1 back to Trade.
  await page.locator("body").press("Alt+Digit6");
  await expect(page).toHaveURL(/#trade\/assistant$/);
  await expect(page.locator(".assistant-section .chat-panel")).toBeVisible();
  await page.locator("body").press("Alt+Digit5");
  await expect(page.locator("[data-empty=auto]")).toBeVisible();
  await page.locator("body").press("Alt+Digit1");
  await expect(page).toHaveURL(/#trade\/market$/);
  await expect(page.locator(".chart-panel")).toBeVisible();

  // Back goes to the previous section.
  await page.goBack();
  await expect(page.locator("[data-empty=auto]")).toBeVisible();
});

test("an address names the section at start; Developer keeps the activity bar", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.route("**/api/me", (r) => r.fulfill({ json: me(null) }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${home}#trade/auto`);
  await ready(page);
  await expect(page.locator("[data-empty=auto]")).toBeVisible();

  await page.locator(".role-option[data-role=developer]").click();
  await expect(rail(page)).toBeHidden();
  await expect(page.locator(".activity")).toBeVisible();
  await expect(page.locator(".activity [data-toggle]")).toHaveCount(4);
  await expect(page.locator(".trader-section-view")).toBeHidden();
  await expect(page.locator(".center")).toBeVisible();
  await expect(page.locator(".chart-panel")).toBeVisible();
  await expect(page.locator(".mode-paper")).toBeVisible();
  await expect(page.locator(".account-chip")).toBeHidden();
  // Alt+digits do nothing outside the Trader role.
  await page.locator("body").press("Alt+Digit4");
  await expect(page.locator(".trader-section-view")).toBeHidden();
});

test("signed out: the chip shows the paper balance; the menu has paper, real off and sign in", async ({
  page,
}) => {
  await asTrader(page);
  await expect(page.locator(".mode-paper")).toBeHidden();
  const chip = page.locator(".account-chip");
  await expect(chip).toHaveText("Paper · 10,000.00");
  await chip.click();
  const menu = page.locator(".account-menu-pop[role=menu]");
  await expect(menu).toBeVisible();
  await expect(menu.locator(".chip-row")).toHaveCount(3);
  await expect(menu.locator(".chip-paper")).toHaveAttribute("aria-checked", "true");
  const real = menu.locator(".chip-real");
  await expect(real).toHaveAttribute("aria-disabled", "true");
  await expect(real).toContainText("Not switched on in your country");
  await expect(menu.locator(".chip-signin")).toContainText("Sign in");
  await expect(menu.locator(".chip-venue")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(chip).toBeFocused();
});

test("signed in: connected venues show read only; real money stays disabled", async ({ page }) => {
  await asTrader(page, ADA, "VN");
  await page.locator(".account-chip").click();
  const menu = page.locator(".account-menu-pop");
  await expect(menu.locator(".chip-venue")).toHaveCount(1);
  await expect(menu.locator(".chip-venue")).toContainText("Binance");
  await expect(menu.locator(".chip-venue")).toContainText("Read only");
  await expect(menu.locator(".chip-venue")).toBeDisabled();
  await expect(menu.locator(".chip-real")).toBeDisabled();
  await expect(menu.locator(".chip-real")).toContainText("Not switched on in your country");
  await expect(menu.locator(".chip-signin")).toHaveCount(0);
  // Clicking the disabled rows changes nothing; the paper account stays selected.
  await menu.locator(".chip-real").click({ force: true });
  await expect(menu.locator(".chip-paper")).toHaveAttribute("aria-checked", "true");
});

test("Vietnamese labels on the rail", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("glot-studio.lang", "vi"));
  await asTrader(page);
  await expect(rail(page).locator(".trader-rail-item")).toHaveText([
    "Giao dịch",
    "Thị trường",
    "Danh mục",
    "Cảnh báo",
    "Tự động",
    "Trợ lý",
    "Tài khoản",
  ]);
  await expect(page.locator(".account-chip")).toHaveText("Giấy · 10,000.00");
});

for (const theme of ["dark", "light"] as const) {
  test(`rail, empty section and account menu have no WCAG AA violations (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await asTrader(page, ADA, "VN");
    await page.locator(".trader-rail-item[data-section=account]").click();
    await page.locator(".account-chip").click();
    await expect(page.locator(".chip-venue")).toHaveCount(1);
    const result = await new AxeBuilder({ page })
      .include("nav.trader-rail")
      .include(".trader-section-view")
      .include(".account-chip-wrap")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      result.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}
