// Economic calendar in the Trader role: the opener under the chart, the view, filters, a failed
// read. The feed relay's answer is mocked; the dates are made up around the test's clock.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openTrader } from "./paper-helpers";

const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const event = (kind: string, currency: string, impact: string, time: string) => ({
  id: `${kind}:x`,
  kind,
  title: `Server title ${kind}`,
  currency,
  impact,
  day: time.slice(0, 10),
  time,
  source: "bls",
  url: "https://www.bls.gov/schedule/",
});
const BODY = {
  events: [
    event("us_cpi", "USD", "high", soon(30)),
    event("eu_retail", "EUR", "low", soon(50)),
    event("new_kind", "GBP", "high", soon(70)),
  ],
  sources: [
    {
      id: "bls",
      name: "U.S. Bureau of Labor Statistics",
      url: "https://www.bls.gov/schedule/",
      license: "Public domain",
    },
  ],
};
const view = (page: Page) => page.locator(".calendar-view");

test("names the next release, opens the calendar and filters it", async ({ page }) => {
  await page.route("**/api/feed/v1/calendar?*", (r) => r.fulfill({ json: BODY }));
  await openTrader(page);
  const opener = page.locator(".cal-open");
  await expect(opener).toContainText("Next: US consumer prices (CPI), in 1 d");
  await opener.click();
  await expect(view(page)).toBeVisible();
  await expect(view(page).locator(".cal-event")).toHaveCount(2);
  await expect(view(page).locator(".cal-name").last()).toHaveText("Server title new_kind");
  await view(page).getByRole("button", { name: "All", exact: true }).click();
  await expect(view(page).locator(".cal-event")).toHaveCount(3);
  await view(page).getByRole("button", { name: "USD" }).click();
  await expect(view(page).locator(".cal-event")).toHaveCount(2);
  await expect(view(page)).toContainText("no forecasts");
  const a11y = await new AxeBuilder({ page })
    .include(".calendar-view")
    .include(".cal-open")
    .analyze();
  expect(a11y.violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(view(page)).toBeHidden();
  await expect(opener).toBeFocused();
});

test("says so when the calendar cannot be read, and tries again", async ({ page }) => {
  let ok = false;
  await page.route("**/api/feed/v1/calendar?*", (r) =>
    ok ? r.fulfill({ json: BODY }) : r.fulfill({ status: 503, body: "no" }),
  );
  await openTrader(page);
  await page.locator(".cal-open").click();
  await expect(view(page)).toContainText("could not be loaded");
  ok = true;
  await view(page).getByRole("button", { name: "Try again" }).click();
  await expect(view(page).locator(".cal-event")).toHaveCount(2);
});

test("shows published figures, the previous ones, and what is still missing", async ({ page }) => {
  const figures = (actual: string | null) => [
    { id: "yoy", label: "yoy", unit: "%", actual, previous: "3.7" },
    { id: "new_figure", label: "server label", unit: "K", actual, previous: "-6" },
  ];
  const events = [
    { ...event("us_cpi", "USD", "high", soon(-49)), reference: "2026-11", results: figures("3.4") },
    { ...event("uk_cpi", "GBP", "high", soon(30)), reference: "2026-Q4", results: figures(null) },
  ];
  await page.route("**/api/feed/v1/calendar?*", (r) => r.fulfill({ json: { ...BODY, events } }));
  await openTrader(page);
  await page.locator(".cal-open").click();
  const rows = view(page).locator(".cal-event");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Q4 2026");
  await expect(rows).toContainText("From a year earlier: previous 3.7%");
  await view(page).getByRole("button", { name: "Past 7 days" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("November 2026");
  await expect(rows).toContainText("From a year earlier: 3.4% · previous 3.7%");
  await expect(rows).toContainText("server label: 3.4K · previous -6K");
  const a11y = await new AxeBuilder({ page }).include(".calendar-view").analyze();
  expect(a11y.violations).toEqual([]);
});
