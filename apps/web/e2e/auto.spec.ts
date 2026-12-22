// "Your AI" (C15, C16, server-run bots): the one card that turns a paper bot on with every number
// filled in, asking first or running by itself, the list with one switch per bot, renewing, the
// session form behind "Another bot, or my own numbers", the engine's compile error, TradeGlot's
// stop-all banner, connected apps and stopping for good behind a hold. No passkey is asked for paper.
// TradeGlot ID is mocked (`auto-helpers.ts`); no live host is asked and nothing is sent to a venue.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { limits, openAuto as open, row, section } from "./auto-helpers";
import { hold } from "./paper-helpers";

const quick = (page: Page) => section(page).locator(".auto-quick");
const QUICK_START = ".auto-quick .auto-start";
const FORM_START = ".auto-new .auto-start";
const toast = (page: Page) => page.locator(".toast").last();

/** Opens the session form from the start card. */
async function openForm(page: Page) {
  await section(page).locator(".auto-new-btn").click();
  await quick(page).locator(".auto-custom").click();
  await expect(section(page).locator(".auto-new")).toBeVisible();
}

test("with no bot yet, one hold turns the suggested bot on; it asks first", async ({ page }) => {
  const calls = await open(page, { none: true });
  await expect(quick(page)).toContainText("Sample bot XAUUSD M15");
  await expect(quick(page).locator(".auto-card-close")).toBeHidden();
  await expect(quick(page).locator(".auto-seg-item.num")).toHaveText([
    "300 USD",
    "600 USD",
    "800 USD",
  ]);
  await expect(quick(page).locator(".auto-seg-item[aria-pressed=true]")).toHaveText([
    "300 USD",
    "Ask me first",
  ]);
  await expect(quick(page)).toContainText("Each order can lose about 25.00 USD");
  await hold(page, QUICK_START, 200);
  await page.waitForTimeout(400);
  expect(calls.posts).toEqual([]);
  await hold(page, QUICK_START, 700);
  await expect(toast(page)).toContainText("Bot turned on with paper money.");
  expect(calls.posts).toEqual([
    {
      path: "account/paper/sessions",
      body: {
        kind: "glot",
        name: "Sample bot XAUUSD M15",
        symbol: "XAUUSD",
        timeframe: "M15",
        level: "A2",
        config: {
          riskPct: 0.25,
          maxPositions: 1,
          stopPct: 0.5,
          targetPct: 1,
          dailyLossPct: 1,
          pauseDrawdownPct: 3,
          rule: { type: "ma_cross", fast: 9, slow: 21 },
        },
      },
    },
  ]);
});

test("running by itself gives the limits with the start, in one call", async ({ page }) => {
  const calls = await open(page, { none: true });
  await quick(page).getByRole("button", { name: "600 USD" }).click();
  await quick(page).getByRole("button", { name: "Run by itself, 7 days" }).click();
  await expect(quick(page)).toContainText("stops by itself after 7 days");
  await hold(page, QUICK_START, 700);
  await expect.poll(() => calls.posts.length).toBe(1);
  expect(calls.posts[0]!.body).toMatchObject({
    level: "A3",
    config: { riskPct: 0.5, maxPositions: 2 },
    grant: { dailyLossPct: 2, pauseDrawdownPct: 6, days: 7 },
  });
});

test("a refusal is said on the card", async ({ page }) => {
  await open(page, { none: true, start: [400, { error: "above_money_rules" }] });
  await hold(page, QUICK_START, 700);
  await expect(quick(page).locator(".alerts-problem")).toHaveText(
    "Above your money rules. Pick a smaller amount.",
  );
  await expect(section(page).locator(QUICK_START)).toBeEnabled();
});

test("lists bots with one switch, what they may do, P/L and what happened", async ({ page }) => {
  const calls = await open(page);
  await expect(quick(page)).toBeHidden();
  await expect(row(page, "pss_a")).toContainText("Runs by itself, days left: 6");
  await expect(row(page, "pss_a").locator(".auto-pnl")).toHaveText("+21.30");
  await expect(row(page, "pss_a").locator(".auto-pnl")).toHaveAttribute("data-dir", "up");
  await expect(row(page, "pss_a").locator(".auto-renew")).toHaveCount(0);
  await expect(row(page, "pss_b")).toContainText("Asks you first");
  await expect(row(page, "pss_b").locator(".auto-error")).toContainText("no closed bars");
  await expect(section(page).locator(".auto-bots-card")).toContainText("1 of 5 running");
  const events = section(page).locator(".auto-events-card tbody tr");
  await expect(events).toHaveCount(3);
  await expect(events.nth(2).locator(".auto-badge")).toHaveText("Blocked");
  await expect(section(page)).not.toContainText(/passkey|real money order|Buy now/i);
  await row(page, "pss_b").getByRole("switch").click();
  await expect(toast(page)).toContainText("Bot turned on.");
  await expect(row(page, "pss_b").getByRole("switch")).toHaveAttribute("aria-checked", "true");
  expect(calls.posts.map((c) => c.path)).toEqual(["account/paper/sessions/pss_b/resume"]);
});

test("a bot whose time is over is renewed with one hold", async ({ page }) => {
  const calls = await open(page, { mandates: [] });
  await expect(row(page, "pss_a")).toContainText("Its time to run by itself is over");
  await hold(page, `li[data-session="pss_a"] .auto-renew`, 700);
  await expect(toast(page)).toContainText("Renewed for 7 days.");
  expect(calls.posts).toEqual([{ path: "account/paper/sessions/pss_a/renew", body: { days: 7 } }]);
  await expect(row(page, "pss_a")).toContainText("days left: 7");
});

test("connected apps and unused permissions are taken back with a hold", async ({ page }) => {
  const app = { id: "g1", name: "Claude", scopes: ["market:read", "trade:propose"], own: false };
  const spare = limits(3, { id: "m7", decider: "bot:Old one" });
  const calls = await open(page, { apps: [app], mandates: [limits(6), spare] });
  await expect(section(page).locator(".auto-apps")).toContainText("draft orders; you approve");
  await hold(page, ".auto-disconnect", 1_150);
  await expect(section(page).locator(".auto-apps")).toHaveCount(0);
  await expect(section(page).locator(".auto-spare")).toContainText("Old one");
  await hold(page, ".auto-revoke", 1_150);
  await expect(section(page).locator(".auto-spare")).toHaveCount(0);
  expect(calls.deletes.map((c) => c.path)).toEqual(["account/apps/g1", "account/mandates/m7"]);
});

test("own numbers: the form is prefilled and starts with a hold", async ({ page }) => {
  const calls = await open(page);
  await openForm(page);
  await expect(page.locator("#auto-pauseDrawdownPct")).toHaveValue("3");
  await expect(page.locator("#auto-days")).toBeHidden();
  await section(page).locator('input[name=level][value="A3"]').check();
  await page.locator("#auto-days").selectOption("14");
  await page.locator("#auto-name").fill("Gold morning");
  await page.locator("#auto-riskPct").fill("0.4");
  await page.locator("#auto-riskPct").press("Enter");
  expect(calls.posts).toEqual([]);
  await hold(page, FORM_START, 700);
  await expect(toast(page)).toContainText("Bot turned on with paper money.");
  expect(calls.posts[0]!.body).toMatchObject({
    name: "Gold morning",
    level: "A3",
    config: { riskPct: 0.4 },
    grant: { dailyLossPct: 1, pauseDrawdownPct: 3, days: 14 },
  });
  await expect(section(page).locator(".auto-new")).toBeHidden();
});

test("shows the engine's first compile error and keeps the form", async ({ page }) => {
  await open(page, {
    start: [
      422,
      { error: "glot_compile", message: "3:5 E0102 unknown name `fats`", diagnostics: [] },
    ],
  });
  await openForm(page);
  await section(page).locator('input[name=strategy][value="source"]').check();
  await page.locator("#auto-source").fill('strategy "x"\nlet a = fats\n');
  await hold(page, FORM_START, 700);
  await expect(section(page).locator(".auto-new .alerts-problem")).toHaveText(
    "Your Glot program does not compile. First error:",
  );
  await expect(section(page).locator(".auto-compile")).toHaveText("3:5 E0102 unknown name `fats`");
  await expect(page.locator("#auto-source")).toHaveValue(/fats/);
});

test("a missing stop is named before anything is sent", async ({ page }) => {
  const calls = await open(page);
  await openForm(page);
  await page.locator("#auto-stopPct").fill("");
  await hold(page, FORM_START, 700);
  await expect(section(page).locator(".auto-new .alerts-problem")).toContainText(
    "Every bot needs a stop",
  );
  expect(calls.posts).toEqual([]);
});

test("TradeGlot's stop-all switch shows a banner and turns starting off", async ({ page }) => {
  await open(page, { stopped: true });
  await expect(section(page).locator(".auto-banner")).toContainText(
    "Automation is stopped by TradeGlot.",
  );
  await expect(section(page).locator(".auto-banner")).toContainText("Reason: Feed review");
  await expect(section(page).locator(".auto-new-btn")).toBeDisabled();
  await expect(row(page, "pss_b").getByRole("switch")).toBeDisabled();
});

test("stopping for good needs a 1 s hold; every bot is turned off with one", async ({ page }) => {
  const calls = await open(page);
  await row(page, "pss_b").locator(".auto-link").click();
  await expect(section(page).locator(".auto-view")).toContainText("Asks you first");
  await hold(page, ".auto-view .auto-stop", 300);
  await page.waitForTimeout(300);
  expect(calls.posts).toEqual([]);
  await hold(page, ".auto-view .auto-stop", 1_150);
  await expect
    .poll(() => calls.posts.map((c) => c.path))
    .toEqual(["account/paper/sessions/pss_b/stop"]);
  await expect(section(page).locator(".auto-stopped")).toContainText("Stopped for good (1)");
  await hold(page, ".auto-stop-all", 1_150);
  await expect.poll(() => calls.posts.at(-1)?.path).toBe("account/paper/sessions/pss_a/pause");
  await expect(toast(page)).toContainText("Open positions stay open.");
});

for (const theme of ["dark", "light"] as const) {
  test(`Your AI has no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    const app = { id: "g1", name: "Claude", scopes: ["market:read"], own: false };
    await open(page, { mandates: [], apps: [app] });
    const check = async (name: string) => {
      const r = await new AxeBuilder({ page })
        .include(".trader-section.auto-section")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        r.violations.map(
          (v) => `${name} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
        ),
      ).toEqual([]);
    };
    await check("list");
    await row(page, "pss_a").locator(".auto-link").click();
    await check("bot view");
    await section(page).locator(".auto-new-btn").click();
    await check("start card");
    await quick(page).locator(".auto-custom").click();
    await section(page).locator('input[name=level][value="A3"]').check();
    await check("form");
  });
}
