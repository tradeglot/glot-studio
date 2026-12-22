// Inbox and bell (C03, C13) and the morning report (C12): a draft the gate refuses becomes a
// "Needs you" item and the bell counts it; opening it marks it read; a price alert hit lands in
// the inbox; signed in, connection problems and a stopped automation switch are listed. The
// report tiles show the paper account. Mocked feed and account routes only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixClock, setBelowAlert } from "./alert-helpers";
import { field, openTrader, placeOrder, send } from "./paper-helpers";

const bell = (page: Page) => page.locator(".trader-bell");
const rows = (page: Page) => page.locator(".inbox-view .inbox-row");

async function blockedDraft(page: Page): Promise<void> {
  await field(page, "lots").fill("0.10");
  await field(page, "sl").fill("");
  await expect(send(page)).toBeDisabled();
  await field(page, "lots").press("Enter");
  await expect(page.locator(".toast").last()).toHaveText("Money rules: the order needs a stop");
}

test("a blocked draft needs you: bell count, inbox item, read moves it to Done", async ({
  page,
}) => {
  await openTrader(page);
  await expect(bell(page)).toBeVisible();
  await expect(bell(page)).toHaveAttribute("data-count", "0");
  await blockedDraft(page);
  await expect(bell(page)).toHaveAttribute("data-count", "1");
  await expect(bell(page).locator(".trader-bell-count")).toHaveText("1");
  await expect(bell(page)).toHaveAccessibleName("Inbox, 1 need you");

  await bell(page).click();
  await expect(page).toHaveURL(/#trade\/inbox$/);
  await expect(page.locator(".inbox-tab[data-tab=needs]")).toHaveText("Needs you (1)");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toHaveAttribute("data-kind", "blocked");
  await expect(rows(page).first().locator(".inbox-badge")).toHaveText("Blocked");
  await expect(rows(page).first()).toContainText("Blocked: Buy 0.1 BTCUSDT");
  // The compact card beside the assistant's chat lists it too.
  await page.locator('.trader-rail-item[data-section="assistant"]').click();
  await expect(page.locator(".inbox-card .assistant-card-title")).toHaveText("Inbox (1)");
  await page.locator('.trader-rail-item[data-section="inbox"]').click();

  await rows(page).first().locator(".inbox-text").click();
  await expect(bell(page)).toHaveAttribute("data-count", "0");
  await expect(bell(page).locator(".trader-bell-count")).toBeHidden();
  await expect(page.locator(".inbox-view .inbox-empty")).toHaveText("Nothing needs you right now.");
  await page.locator(".inbox-tab[data-tab=done]").click();
  await expect(rows(page)).toHaveCount(1);

  // A fill is a Done item and does not ring the bell; View goes to the Market.
  await page.locator('.trader-rail-item[data-section="market"]').click();
  await placeOrder(page);
  await bell(page).click();
  await page.locator(".inbox-tab[data-tab=all]").click();
  await expect(rows(page).first()).toHaveAttribute("data-kind", "done");
  await expect(bell(page)).toHaveAttribute("data-count", "0");
  await rows(page).first().locator(".inbox-act").click();
  await expect(page).toHaveURL(/#trade\/portfolio$/);
});

test("the inbox survives a reload and Mark all read clears the bell", async ({ page }) => {
  await openTrader(page);
  await blockedDraft(page);
  await blockedDraft(page);
  await expect(bell(page)).toHaveAttribute("data-count", "2");
  await page.reload();
  await expect(bell(page)).toHaveAttribute("data-count", "2", { timeout: 20_000 });
  await bell(page).click();
  await page.getByRole("button", { name: "Mark all read" }).click();
  await expect(bell(page)).toHaveAttribute("data-count", "0");
});

test("a price alert hit lands in the inbox with Open chart", async ({ page }) => {
  await fixClock(page);
  await openTrader(page);
  await page.goto(`${page.url().split("#")[0]}#trade/inbox/alerts`);
  await expect(page.locator("#inbox-pane-alerts")).toBeVisible({ timeout: 20_000 });
  const market = await page.locator("#alert-symbol").inputValue();
  await setBelowAlert(page, false);
  await expect(bell(page)).toHaveAttribute("data-count", "1", { timeout: 8_000 });
  await bell(page).click();
  const item = rows(page).first();
  await expect(item).toHaveAttribute("data-kind", "alert");
  await expect(item.locator(".inbox-badge")).toHaveText("Price alert");
  await item.locator(".inbox-act").click();
  await expect(page).toHaveURL(/#trade\/market$/);
  await expect(page.locator(".chart-data")).toHaveValue(market);
  await expect(bell(page)).toHaveAttribute("data-count", "0");
});

test("signed in: connection problems and a stopped automation switch are listed", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  const user = { id: "u1", email: "ada@example.com", displayName: "Ada", tier: "free" };
  await page.route("**/api/me", (r) => r.fulfill({ json: { user, providers: ["github"] } }));
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/account/connections", (r) =>
    r.fulfill({
      json: {
        venues: [
          { venue: "binance", name: "Binance", connected: true, status: "revoked" },
          { venue: "okx", name: "OKX", connected: true },
        ],
      },
    }),
  );
  await page.route("**/api/account/automation", (r) =>
    r.fulfill({ json: { stopped: true, since: 1_766_000_000_000, reason: "manual" } }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock#trade/inbox`);
  await expect(bell(page)).toHaveAttribute("data-count", "2", { timeout: 20_000 });
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator(".inbox-view")).toContainText("Binance: connection problem (revoked)");
  await expect(page.locator(".inbox-view")).toContainText(
    "Automation is stopped (manual): new automated orders are refused",
  );
  await expect(
    page.locator('.inbox-view .inbox-row[data-kind="connection"] .inbox-badge'),
  ).toHaveText("Connection");
});

test("the morning report shows the paper account in four tiles", async ({ page }) => {
  await openTrader(page);
  await placeOrder(page);
  await page.locator('.trader-rail-item[data-section="assistant"]').click();
  const report = page.locator(".report-card");
  await expect(report.locator(".assistant-card-title")).toHaveText(
    /^Morning report · (07:30|Today)$/,
  );
  await expect(report.locator("[data-tile=open]")).toHaveText("1");
  await expect(report.locator("[data-tile=equity]")).toHaveText(/^\d{1,2},\d{3}\.\d{2}$/);
  const loss = await report.locator("[data-tile=loss]").textContent();
  expect(Number(loss!.replace(/,/g, ""))).toBeGreaterThan(250);
  expect(Number(loss!.replace(/,/g, ""))).toBeLessThanOrEqual(300);
  await expect(report.locator(".report-text")).toContainText(/session opens at \d\d:\d\d\./);
  await expect(report).toContainText("Paper account; no real money.");
});

for (const theme of ["dark", "light"] as const) {
  test(`inbox, price alerts and the report have no WCAG AA violations (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await openTrader(page);
    await blockedDraft(page);
    await bell(page).click();
    const scan = async () => {
      const result = await new AxeBuilder({ page })
        .include(".assistant-section")
        .include(".trader-bell")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
        ),
      ).toEqual([]);
    };
    await expect(rows(page)).toHaveCount(1);
    await scan();
    await page.locator("#inbox-tab-alerts").click();
    await page.locator("#alert-price").fill("150");
    await page.locator(".alerts-save").click();
    await expect(page.locator(".alerts-row")).toHaveCount(1);
    await scan();
  });
}
