// The Account section on a phone: the phone app opens `#trade/account…` addresses to add an exchange
// key, an MT5 account or TradingView alerts. They show in any role, fit the width, and leaving them
// goes back to the code. TradeGlot ID is mocked; nothing is sent to a venue.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

// Nothing saved: a phone starts in the Developer role.
test.use({
  viewport: { width: 390, height: 844 },
  storageState: { cookies: [], origins: [] },
});

const section = (page: Page) => page.locator(".trader-section.ac-section");
const studio = (page: Page) => page.locator(".studio");
const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });

const made = {
  url: `https://id.tradeglot.com/hook/tradingview/${"a".repeat(43)}`,
  source: { createdAt: 2, lastAt: null, passphrase: false },
};

async function open(page: Page, hash: string, signedIn = true): Promise<void> {
  const user = {
    id: "u1",
    email: "ada@example.com",
    displayName: "Ada",
    avatarUrl: null,
    tier: "free",
  };
  await page.route("**/api/account/**", (r) => json(r, {}, signedIn ? 404 : 401));
  await page.route("**/api/me", (r) =>
    json(r, {
      user: signedIn ? user : null,
      providers: ["github"],
      signInOrigin: "https://id.tradeglot.com",
    }),
  );
  await page.route("**/api/account/venues", (r) =>
    json(r, {
      venues: [
        { id: "binance", name: "Binance", kind: "key", on: true, connected: true, level: "A0" },
      ],
    }),
  );
  await page.route("**/api/account/alert-source", (r) =>
    json(r, r.request().method() === "POST" ? made : { source: null, events: [] }),
  );
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock${hash}`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

/** Nothing in the section is cut off or needs sideways scrolling. */
async function fits(page: Page): Promise<void> {
  const wide = await page.evaluate(() => {
    const view = document.querySelector(".trader-section-view")!;
    return [document.documentElement, view, ...view.querySelectorAll(".pf-card-body")].filter(
      (e) => e.scrollWidth > e.clientWidth + 1,
    ).length;
  });
  expect(wide).toBe(0);
}

test("the app's Add connection link opens on a phone: key, MT5 and TradingView forms", async ({
  page,
}) => {
  await open(page, "#trade/account/connect");
  await expect(studio(page)).toHaveAttribute("data-phone-view", "account");
  await expect(page).toHaveURL(/#trade\/account\/connect$/);
  await expect(section(page).locator(".ac-search")).toBeInViewport();
  await expect(page.locator(".phone-dock")).toBeHidden();
  await expect(page.locator(".editor-area")).toBeHidden();
  const title = section(page).locator("#ac-venue-title");
  for (const [id, name] of [
    ["binance", "Binance"],
    ["mt5", "MT5"],
    ["tradingview", "TradingView"],
  ] as const) {
    await section(page).locator(`.ac-venue-card[data-venue="${id}"]`).click();
    await expect(title).toContainText(name);
    // The form is under the grid, so picking an entry goes to it.
    await expect(title).toBeInViewport();
    await fits(page);
    if (id === "binance") await expect(section(page).locator("#ac-apiKey")).toBeVisible();
  }
  await section(page).locator(".ac-alert-create").click();
  await expect(section(page).locator("#ac-alert-url")).toHaveValue(made.url);
  await fits(page);
});

test("connections and settings fit a phone and pass WCAG AA; the role is not changed", async ({
  page,
}) => {
  await open(page, "#trade/account");
  const axe = async () => {
    const { violations } = await new AxeBuilder({ page })
      .include(".trader-section-view")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual(
      [],
    );
  };
  await expect(section(page).locator('tr[data-conn="binance"] .ac-remove')).toBeVisible();
  await fits(page);
  await axe();
  await section(page).locator('.pf-tab[data-tab="settings"]').click();
  await fits(page);
  await axe();
  expect(await page.evaluate(() => localStorage.getItem("glot-studio.role"))).toBeNull();
  // Wider again (a rotated phone, a resized window): the Developer role shows its workspace.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(section(page)).toBeHidden();
  await expect(page.locator(".editor-area")).toBeVisible();
});

test("signed out: sign in is offered", async ({ page }) => {
  await open(page, "#trade/account/connect", false);
  await section(page).locator(".ac-sign-in").click();
  await expect(page.locator("dialog a[data-provider=github]")).toBeVisible();
});

test("the Account tab has an address, and leaving it gives the address up", async ({ page }) => {
  await open(page, "");
  await expect(studio(page)).toHaveAttribute("data-phone-view", "code");
  await page.locator(".phone-tab[data-phone-view=account]").click();
  await expect(section(page)).toBeVisible();
  await expect(page).toHaveURL(/#trade\/account$/);
  await page.locator(".phone-tab[data-phone-view=code]").click();
  await expect(section(page)).toBeHidden();
  await expect(page.locator(".editor-area")).toBeVisible();
  expect(page.url()).not.toContain("#");
});

test("on a wide screen the Add connection address opens it too", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await open(page, "#trade/account/connect");
  await expect(section(page).locator(".ac-search")).toBeVisible();
  await expect(page).toHaveURL(/#trade\/account\/connect$/);
});
