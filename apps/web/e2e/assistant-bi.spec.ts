// Analysis playbook report cards (hub report-view.mjs): bias gauge, chart with the trend channel,
// entry zone, stop and targets and the projected path, the trade plan, timeframes and scenarios;
// the market overview shows tiles. Fixtures are hub output on synthetic candles. Mocked routes.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pair from "./fixtures/report-pair.json" with { type: "json" };
import overview from "./fixtures/report-overview.json" with { type: "json" };

const ADA = {
  id: "u1",
  email: "ada@example.com",
  displayName: "Ada",
  avatarUrl: null,
  tier: "free",
};

async function ask(page: Page, report: unknown, text: string): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("glot-studio.role", "trader");
    localStorage.setItem("glot.trader.morning", new Date().toDateString());
  });
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: { user: ADA, providers: ["github"], signInOrigin: "https://id.example.test" },
    }),
  );
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/account/lexicon", (r) => r.fulfill({ json: { words: [], max: 500 } }));
  await page.route(/\/api\/account\/hub\/assistant_chat/, (r) => {
    const body = { text: "Gold leans up on the higher timeframes.", cards: [report], usage: null };
    return r.fulfill({
      json: { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body },
    });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock#trade/assistant`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".chat-input").fill(text);
  await page.locator(".chat-input").press("Enter");
}

test("a pair analysis shows the gauge, the drawn plan and the plan card; the rest under Show all", async ({
  page,
}) => {
  await ask(page, pair, "analyze gold in detail");
  const card = page.locator(".areport-card[data-layout=pair]").last();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.locator(".abi-gauge")).toContainText("+");
  await expect(card.locator(".abi-needle")).toHaveCount(1);
  const chart = card.locator(".tchart");
  await expect(chart.locator(".abi-chm")).toHaveCount(1);
  await expect(chart.locator(".abi-zone-buy")).toHaveCount(1);
  await expect(chart.locator("g.abi-sl")).toHaveCount(1);
  await expect(chart.locator("g.abi-tp")).toHaveCount(2);
  await expect(chart.locator(".abi-path")).toHaveCount(1);
  await expect(card.locator(".abi-plan[data-side=buy] .abi-side")).toBeVisible();
  await expect(card.locator(".abi-mtf")).toBeHidden();
  await card.locator(".areport-toggle").click();
  await expect(card.locator(".abi-mtf .abi-row:not(.abi-head)")).toHaveCount(3);
  await expect(card.locator(".abi-s")).toHaveCount(3);
  if (process.env.BI_SHOTS)
    await card.screenshot({ path: `${process.env.BI_SHOTS}/studio-pair.png` });
  const axe = await new AxeBuilder({ page }).include(".areport-card").analyze();
  expect(
    axe.violations.map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(" "))
          .slice(0, 3)
          .join(" , ")}`,
    ),
  ).toEqual([]);
});

test("a market overview shows one tile per symbol with a sparkline", async ({ page }) => {
  await ask(page, overview, "how are markets today?");
  const card = page.locator(".areport-card[data-layout=overview]").last();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.locator(".abi-tile")).toHaveCount(3);
  await expect(card.locator(".abi-spark")).toHaveCount(3);
  await expect(card.locator(".abi-mtf")).toBeVisible();
  if (process.env.BI_SHOTS)
    await card.screenshot({ path: `${process.env.BI_SHOTS}/studio-overview.png` });
});
