// Market table and Acme scores (C05 score column, C09): the K1 hub bridge
// (`/api/account/hub/:tool`) is mocked with page.route in three shapes (linked with a signal, not
// linked, failing), plus signed out. Scores show only when linked and are labeled analytics, not
// advice; the table still works without them. Fill ticket only fills the paper ticket: no order is
// placed and nothing is sent to a venue. Numbers are made up, not market data.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { MARKET, field, home, openRows, ticket } from "./paper-helpers";

const ADA = {
  id: "u1",
  email: "ada@example.com",
  displayName: "Ada",
  avatarUrl: null,
  tier: "free",
};
const NOTICE = { type: "text", text: "Source: Acme, a third-party data partner." };
const view = (page: Page) => page.locator(".market-table-view");
const detail = (page: Page) => page.locator(".mk-detail");
const btcRow = (page: Page) => view(page).locator(`tr[data-value="${MARKET}"]`);

type Hub = "linked" | "notLinked" | "error";

const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });
const text = (body: unknown, isError = false) => ({
  content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body) }, NOTICE],
  ...(isError ? { isError: true } : {}),
});

async function open(page: Page, user: unknown, hub: Hub = "linked"): Promise<string[]> {
  const calls: string[] = [];
  await page.addInitScript((m) => {
    localStorage.setItem("glot-studio.role", "trader");
    localStorage.setItem("glot-studio.watchlist", JSON.stringify([m]));
  }, MARKET);
  await page.route("**/api/account/**", (r) => json(r, {}, 404));
  await page.route("**/api/me", (r) =>
    json(r, { user, providers: ["github"], signInOrigin: "https://id.example.test" }),
  );
  await page.route("https://id.example.test/**", (r) => json(r, {}, 404));
  await page.route("**/api/account/hub/*", (r) => {
    const tool = new URL(r.request().url()).pathname.split("/").pop()!;
    calls.push(tool);
    if (hub === "error") return json(r, { error: "hub_unavailable" }, 502);
    if (hub === "notLinked")
      return json(r, text("Acme is not linked yet. Link it in your TradeGlot account.", true));
    if (tool === "acme_list_symbols")
      return json(r, text({ symbols: [{ symbol: "BTCUSDT" }, { symbol: "XAUUSD" }] }));
    const args = (r.request().postDataJSON() as { arguments: { symbol: string } }).arguments;
    if (args.symbol !== "BTCUSDT") return json(r, text({ signals: [] }));
    return json(
      r,
      text({
        time_basis: "broker_server",
        signals: [
          {
            time: 1000,
            symbol: "BTCUSDT",
            tf: "M15",
            direction: "BUY",
            price: 100,
            score: 74,
            sl: 90,
            tp: [130],
            reasons: ["Example reason one", "Example reason two"],
            strategy_code: "SC-X-01",
          },
        ],
      }),
    );
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  return calls;
}

test("linked: watchlist score, table with Acme columns, detail fills the paper ticket", async ({
  page,
}) => {
  const calls = await open(page, ADA);
  const score = page.locator(`.watch-row[data-value="${MARKET}"] .watch-score`);
  await expect(score).toHaveText("74", { timeout: 15_000 });
  await expect(page.locator(".watch-score-status")).toContainText("not advice");

  await page.locator(".watch-expand").click();
  await expect(view(page)).toBeVisible();
  await expect(view(page).locator('[role=tab][aria-selected="true"]')).toContainText(
    /Opportunities \(\d+\)/,
  );
  await expect(view(page).locator("thead th")).toContainText(["Score", "Acme", "State"]);
  await expect(btcRow(page).locator(".mk-score")).toHaveText("74");
  await expect(btcRow(page).locator(".mk-side")).toHaveText("Buy");
  await expect(btcRow(page).locator(".mk-price")).toHaveText(/^\d{2,3}\.\d{2}$/, {
    timeout: 15_000,
  });

  await btcRow(page).locator(".mk-pick").click();
  await expect(btcRow(page).locator(".mk-pick")).toBeFocused();
  await expect(btcRow(page).locator(".mk-pick")).toHaveAttribute("aria-current", "true");
  await expect(detail(page).locator(".mk-detail-title")).toContainText("BTCUSDT");
  await expect(detail(page).locator(".mk-big")).toHaveText("74");
  await expect(detail(page)).toContainText("Example reason one");
  await expect(detail(page)).toContainText("broker server time");
  await expect(detail(page).locator(".mk-plan")).toContainText(
    "Paper account, filled at the Binance price",
  );
  await expect(detail(page).locator(".mk-plan")).toContainText("90.00");
  await expect(detail(page).locator(".mk-plan")).toContainText("130.00");
  await expect(detail(page).locator(".mk-gate")).toBeVisible();
  await expect(detail(page).locator(".mk-detail-foot")).toHaveText(
    "Acme analytics, not advice. Trading is risky.",
  );
  await expect(view(page).getByRole("button", { name: /place|send|buy now/i })).toHaveCount(0);

  await detail(page).locator(".mk-fill").click();
  await expect(view(page)).toBeHidden();
  await expect(page.locator(".chart-data")).toHaveValue(MARKET);
  await expect(field(page, "sl")).toHaveValue("90.00");
  await expect(field(page, "tp")).toHaveValue("130.00");
  await expect(
    ticket(page).locator('.ticket-side[data-side="BUY"][aria-pressed="true"]'),
  ).toBeVisible();
  await expect(openRows(page)).toHaveCount(0);
  expect(calls).toContain("acme_get_signals");
  expect(calls.every((c) => c.startsWith("acme_"))).toBe(true);
});

test("star adds and removes the watchlist row; Escape closes the table", async ({ page }) => {
  await open(page, ADA);
  await page.locator(".watch-expand").click();
  await view(page).locator('[role=tab][data-tab="all"]').click();
  const row = view(page)
    .locator("tbody tr")
    .filter({ hasNot: btcRow(page) })
    .first();
  const value = await row.getAttribute("data-value");
  const star = row.locator(".mk-star");
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await expect(view(page).locator(`tr[data-value="${value}"] .mk-star`)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(`.watch-row[data-value="${value}"]`)).toHaveCount(1);
  await view(page).locator(`tr[data-value="${value}"] .mk-star`).click();
  await expect(page.locator(`.watch-row[data-value="${value}"]`)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(view(page)).toBeHidden();
  await expect(page.locator(".watch-expand")).toBeFocused();
});

for (const [hub, words] of [
  ["notLinked", "Acme is not linked"],
  ["error", "could not be loaded"],
] as const) {
  test(`${hub}: no scores, a reason, prices still work`, async ({ page }) => {
    await open(page, ADA, hub);
    await expect(page.locator(".watch-score-status")).toContainText(words, { timeout: 15_000 });
    await expect(page.locator(`.watch-row[data-value="${MARKET}"] .watch-score`)).toHaveText("–");
    await page.locator(".watch-expand").click();
    await expect(view(page).locator(".mk-note")).toContainText(words);
    await expect(view(page).locator("thead th")).toHaveText(["Symbol", "Price", "Today", "Watch"]);
    await expect(btcRow(page).locator(".mk-price")).toHaveText(/^\d{2,3}\.\d{2}$/, {
      timeout: 15_000,
    });
    await expect(detail(page)).toContainText(words);
    await expect(detail(page).locator(".mk-fill")).toHaveCount(0);
  });
}

test("signed out: no hub call, the C25 footer, table without scores", async ({ page }) => {
  const calls = await open(page, null);
  await expect(page.locator(".watch-score-note")).toHaveText("Acme score needs sign-in");
  await expect(page.locator(".watch-score-status")).toBeHidden();
  await page.locator(".watch-expand").click();
  await expect(view(page).locator(".mk-note")).toHaveText("Acme score needs sign-in");
  await expect(view(page).locator("thead th")).toHaveCount(4);
  expect(calls).toEqual([]);
});

for (const theme of ["dark", "light"] as const) {
  test(`market table passes axe (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await open(page, ADA);
    await expect(page.locator(".watch-score").first()).toHaveText("74", { timeout: 15_000 });
    await page.locator(".watch-expand").click();
    await expect(detail(page).locator(".mk-big")).toHaveText("74");
    const r = await new AxeBuilder({ page })
      .include(".market-table-view")
      .include(".watchlist")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
  });
}
