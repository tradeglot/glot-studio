// Partner strategy sessions in Automation: the strategy picker read through the hub bridge, the
// timeframes limited to the chosen strategy's, the money rules sharing switch, the partner's
// refusals in words and the kind in the running view. TradeGlot ID and the hub are mocked
// (`auto-helpers.ts`, made-up strategies); no live host is asked and nothing reaches a venue.
import { expect, test, type Page } from "@playwright/test";
import { json, openAuto, row, section, type Opts } from "./auto-helpers";
import { hold } from "./paper-helpers";

const STRATEGIES = {
  strategies: [
    { id: "trend_a", name: "Trend A", tfs: ["M5", "M15"] },
    { id: "swing_b", name: "Swing B", tfs: ["H1", "H4"] },
  ],
};
const PARTNER_SESSION = {
  id: "pss_p",
  kind: "partner",
  name: "Partner gold",
  symbol: "XAUUSD",
  timeframe: "M15",
  level: "A2",
  mandateId: null,
  state: "running",
  config: { riskPct: 0.5, maxPositions: 2, stopPct: 1, strategyId: "trend_a" },
  lastError: null,
  createdAt: 3,
};

interface Partner {
  hub?: unknown;
  hubStatus?: number;
  rules?: boolean;
}

/** Opens Automation, then mocks the hub and sharing (after the catch-all 404 of `mockId`). */
async function open(page: Page, p: Partner = {}, o: Opts = {}) {
  const calls = await openAuto(page, { sessions: [PARTNER_SESSION], ...o });
  const asked: string[] = [];
  await page.route("**/api/account/hub/*", (r) => {
    asked.push(new URL(r.request().url()).pathname);
    return json(
      r,
      p.hub ?? { content: [{ type: "text", text: JSON.stringify(STRATEGIES) }] },
      p.hubStatus ?? 200,
    );
  });
  await page.route("**/api/account/partners/acme/shares", (r) =>
    json(r, { shares: { balance: false, rules: p.rules ?? true, lexicon: false } }),
  );
  await section(page).locator(".auto-new-btn").click();
  await section(page).locator(".auto-custom").click();
  await section(page).locator('input[name=strategy][value="partner"]').check();
  return { calls, asked };
}

const options = (page: Page) =>
  page
    .locator("#auto-timeframe option")
    .evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value));

test("picks a partner strategy, offers only its timeframes and starts a partner session", async ({
  page,
}) => {
  const { calls, asked } = await open(page);
  await expect(row(page, "pss_p")).toContainText("Partner strategy");
  await expect(page.locator("#auto-strategyId option")).toHaveText([
    "Choose a strategy",
    "Trend A",
    "Swing B",
  ]);
  expect(asked.filter((a) => a.endsWith("/acme_list_strategies"))).toHaveLength(1);
  await expect(section(page).locator(".auto-new .auto-start")).toBeDisabled();
  await page.locator("#auto-strategyId").selectOption("swing_b");
  await expect.poll(() => options(page)).toEqual(["H1", "H4"]);
  await expect(page.locator("#auto-timeframe")).toHaveValue("H1");
  await page.locator("#auto-strategyId").selectOption("trend_a");
  await expect.poll(() => options(page)).toEqual(["M5", "M15"]);
  await expect(page.locator("#auto-timeframe")).toHaveValue("M15");
  await expect(section(page).locator("#auto-fast")).toBeHidden();
  await page.locator("#auto-name").fill("Partner gold");
  await hold(page, ".auto-new .auto-start", 700);
  await expect(page.locator(".toast").last()).toContainText("Bot turned on");
  expect(calls.posts[0]).toEqual({
    path: "account/paper/sessions",
    body: {
      kind: "partner",
      name: "Partner gold",
      symbol: "XAUUSD",
      timeframe: "M15",
      level: "A2",
      config: {
        riskPct: 0.25,
        maxPositions: 1,
        stopPct: 2,
        targetPct: 1,
        dailyLossPct: 1,
        pauseDrawdownPct: 3,
        strategyId: "trend_a",
      },
    },
  });
});

test("shows the running view of a partner session", async ({ page }) => {
  await open(page);
  await section(page).locator(".auto-form-buttons .btn-ghost").click();
  await row(page, "pss_p").locator(".auto-link").click();
  await expect(section(page).locator(".auto-view")).toContainText("Partner strategy trend_a");
});

test("money rules sharing off: says why, links to Account and keeps Start off", async ({
  page,
}) => {
  await open(page, { rules: false });
  const status = section(page).locator(".auto-partner-status");
  await expect(status).toContainText("sharing your money rules with the partner must be on");
  await expect(status.locator("a")).toHaveAttribute("href", "#trade/account");
  await expect(page.locator("#auto-strategyId")).toBeDisabled();
  await expect(section(page).locator(".auto-new .auto-start")).toBeDisabled();
});

test("partner not linked is named with the Account link", async ({ page }) => {
  await open(page, {
    hub: { isError: true, content: [{ type: "text", text: "S is not linked" }] },
  });
  const status = section(page).locator(".auto-partner-status");
  await expect(status).toContainText("Link the partner to your TradeGlot account first.");
  await expect(status.locator("a")).toHaveAttribute("href", "#trade/account");
  await expect(section(page).locator(".auto-new .auto-start")).toBeDisabled();
});

test("a failing hub offers Try again, which reads the list again", async ({ page }) => {
  await open(page, { hub: { error: "hub_off" }, hubStatus: 503 });
  await expect(section(page).locator(".auto-partner-status")).toContainText("could not be read");
  await page.unroute("**/api/account/hub/*");
  await page.route("**/api/account/hub/*", (r) =>
    json(r, { content: [{ type: "text", text: JSON.stringify(STRATEGIES) }] }),
  );
  await section(page).locator(".auto-partner-retry").click();
  await expect(page.locator("#auto-strategyId option")).toHaveCount(3);
  await expect(section(page).locator(".auto-partner-status")).toBeHidden();
});

const REFUSALS: [string, number, Record<string, unknown>, RegExp][] = [
  ["partner_sharing_off", 409, {}, /Turn on sharing your money rules with the partner first/],
  ["unknown_strategy", 422, {}, /does not offer this strategy any more/],
  ["strategy_timeframe", 422, { allowed: ["M5"] }, /It serves: M5\./],
  ["partner_signals", 422, { message: "no symbol" }, /signals for this symbol could not be read/],
  ["partner_unavailable", 502, {}, /partner is not answering right now/],
  ["partner_unavailable", 503, {}, /partner is not answering right now/],
];

for (const [code, status, extra, text] of REFUSALS) {
  test(`start refused with ${code} (${status}) is shown in words`, async ({ page }) => {
    await open(page, {}, { start: [status, { error: code, ...extra }] });
    await page.locator("#auto-strategyId").selectOption("trend_a");
    await page.locator("#auto-name").fill("Partner gold");
    await hold(page, ".auto-new .auto-start", 700);
    const problem = section(page).locator(".auto-new .alerts-problem");
    await expect(problem).toContainText(text);
    if (code === "partner_sharing_off")
      await expect(problem.locator("a")).toHaveAttribute("href", "#trade/account");
    if (code === "partner_signals")
      await expect(section(page).locator(".auto-compile")).toHaveText("no symbol");
  });
}
