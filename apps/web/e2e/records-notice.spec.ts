// The notice about new account records: signed-in people see it once, signed-out people never.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ADA = {
  id: "u1",
  email: "ada@example.com",
  displayName: "Ada",
  avatarUrl: null,
  tier: "free",
};
const notice = (page: Page) => page.locator(".records-notice");

async function open(page: Page, user: unknown): Promise<void> {
  await page.clock.setFixedTime(new Date("2026-12-23T08:00:00Z"));
  await page.route("**/api/me", (r) =>
    r.fulfill({ json: { user, providers: ["github"], signInOrigin: "https://id.example.test" } }),
  );
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

test("signed in: shown with a link to the policy, closed for good", async ({ page }) => {
  await open(page, ADA);
  await expect(notice(page)).toContainText("December 29, 2026");
  await expect(notice(page).getByRole("link")).toHaveAttribute(
    "href",
    "https://tradeglot.com/privacy/#new-from-december-29-2026",
  );
  const { violations } = await new AxeBuilder({ page }).include(".records-notice").analyze();
  expect(violations).toEqual([]);
  await notice(page).getByRole("button", { name: "Got it" }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(notice(page)).toHaveCount(0);
});

test("signed out: never shown", async ({ page }) => {
  await open(page, null);
  await expect(notice(page)).toHaveCount(0);
});
