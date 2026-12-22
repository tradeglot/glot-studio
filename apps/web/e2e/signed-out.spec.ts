// Signed-out state of the Trader role (C25): a banner over the Market section with Sign in, a
// watchlist footer that Acme scores need sign-in, and paper orders still work. Nothing shows
// when signed in or when accounts are off. Account endpoints are mocked; no live host is reached.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { MARKET, openRows, placeOrder, ticket } from "./paper-helpers";

const home = `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`;
const banner = (page: Page) => page.locator(".trader-signed-out");
const ADA = {
  id: "u1",
  email: "ada@example.com",
  displayName: "Ada",
  avatarUrl: null,
  tier: "free",
};

async function open(
  page: Page,
  user: unknown,
  providers: string[],
  role = "trader",
): Promise<void> {
  await page.addInitScript((r) => localStorage.setItem("glot-studio.role", r), role);
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: {
        user,
        providers,
        signInOrigin: "https://id.example.test",
        aiLimits: { anon: 10 },
      },
    }),
  );
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("https://id.example.test/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

test("signed out: banner, score footer, Sign in opens the sign-in dialog, paper works", async ({
  page,
}) => {
  await open(page, null, ["github"]);
  await expect(banner(page)).toBeVisible();
  await expect(banner(page)).toContainText("real prices, paper orders work now");
  await expect(page.locator(".watch-score-note")).toHaveText("Acme score needs sign-in");

  await banner(page).getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("dialog.account-dialog")).toBeVisible();
  await page.locator("dialog.account-dialog").getByRole("button", { name: "Close" }).click();

  await page.locator(".chart-data").selectOption(MARKET, { force: true });
  await expect(ticket(page).locator(".ticket-side[data-side=BUY] .ticket-side-price")).toHaveText(
    /^\d{2,3}\.\d{2}$/,
    { timeout: 15_000 },
  );
  await placeOrder(page);
  await expect(openRows(page)).toHaveCount(1);
});

test("the banner hides for the session once dismissed, and outside Market", async ({ page }) => {
  await open(page, null, ["github"]);
  await expect(banner(page)).toBeVisible();
  await page.locator(".trader-rail-item[data-section=portfolio]").click();
  await expect(banner(page)).toBeHidden();
  await page.locator(".trader-rail-item[data-section=market]").click();
  await expect(banner(page)).toBeVisible();
  await banner(page).getByRole("button", { name: "Hide this notice" }).click();
  await expect(banner(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("body[data-trader-account=signed-out]")).toBeAttached({
    timeout: 20_000,
  });
  await expect(banner(page)).toHaveCount(0);
});

test("no banner when signed in", async ({ page }) => {
  await open(page, ADA, ["github"]);
  await expect(page.locator("body[data-trader-account=signed-in]")).toBeAttached();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.locator(".watch-score-note")).toHaveCount(0);
});

test("no banner when accounts are off", async ({ page }) => {
  await open(page, null, []);
  await expect(page.locator("body[data-trader-account=off]")).toBeAttached();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.locator(".watch-score-note")).toHaveCount(0);
});

test("Developer role: no banner", async ({ page }) => {
  await open(page, null, ["github"], "developer");
  await expect(page.locator("body[data-trader-account=signed-out]")).toBeAttached();
  await expect(banner(page)).toBeHidden();
});

for (const theme of ["dark", "light"] as const) {
  test(`banner, score footer and session strip pass axe (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await open(page, null, ["github"]);
    await expect(banner(page)).toBeVisible();
    const result = await new AxeBuilder({ page })
      .include(".trader-signed-out")
      .include(".watch-score-note")
      .include(".session-strip")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      result.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}
