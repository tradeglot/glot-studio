// Automation section (C15, C16 server-run): the sessions list with P/L from the journal, starting a
// session, the engine's compile error, TradeGlot's stop-all banner, A3 without signed limits and
// stop behind a 1 s hold. TradeGlot ID is mocked (`auto-helpers.ts`); no live host is asked and
// nothing is sent to a venue.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openAuto as open, row, section } from "./auto-helpers";
import { hold } from "./paper-helpers";

test("lists sessions with state, P/L from the journal, last error and events", async ({ page }) => {
  await open(page);
  await expect(row(page, "pss_a")).toContainText("Running");
  await expect(row(page, "pss_a").locator(".auto-pnl")).toHaveText("+21.30");
  await expect(row(page, "pss_a").locator(".auto-pnl")).toHaveAttribute("data-dir", "up");
  await expect(row(page, "pss_b")).toContainText("Paused");
  await expect(row(page, "pss_b")).toContainText("Glot bot");
  await expect(row(page, "pss_b").locator(".auto-error")).toContainText("no closed bars");
  await expect(section(page).locator('.pf-tile[data-tile="running"] .pf-tile-value')).toHaveText(
    "1 / 5",
  );
  await expect(section(page).locator('.pf-tile[data-tile="proposals"]')).toBeHidden();
  const events = section(page).locator(".auto-events-card tbody tr");
  await expect(events).toHaveCount(3);
  await expect(events.first()).toHaveAttribute("data-kind", "closed");
  await expect(events.nth(2).locator(".auto-badge")).toHaveText("Blocked");
  await row(page, "pss_a").locator(".auto-link").click();
  await expect(section(page).locator(".auto-view")).toContainText("Moving-average cross 9 / 21");
  await expect(section(page).locator(".auto-levels")).toContainText("Paper TradeGlot");
  await expect(section(page)).not.toContainText(/real money order|Buy now/i);
});

test("starts a session with the built-in rule", async ({ page }) => {
  const calls = await open(page);
  await section(page).locator(".auto-new-btn").click();
  await page.locator("#auto-name").fill("Gold morning");
  await page.locator("#auto-symbol").fill("XAUUSD");
  await section(page).locator(".auto-start").click();
  await expect(page.locator(".toast").last()).toContainText("Session started on paper.");
  expect(calls.posts[0]).toEqual({
    path: "account/paper/sessions",
    body: {
      kind: "glot",
      name: "Gold morning",
      symbol: "XAUUSD",
      timeframe: "M15",
      level: "A2",
      config: {
        riskPct: 0.5,
        maxPositions: 2,
        stopPct: 1,
        rule: { type: "ma_cross", fast: 9, slow: 21 },
      },
    },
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
  await section(page).locator(".auto-new-btn").click();
  await page.locator("#auto-name").fill("My bot");
  await section(page).locator('input[name=strategy][value="source"]').check();
  await page.locator("#auto-source").fill('strategy "x"\nlet a = fats\n');
  await section(page).locator(".auto-start").click();
  await expect(section(page).locator(".auto-new .alerts-problem")).toHaveText(
    "Your Glot program does not compile. First error:",
  );
  await expect(section(page).locator(".auto-compile")).toHaveText("3:5 E0102 unknown name `fats`");
  await expect(page.locator("#auto-source")).toHaveValue(/fats/);
});

test("a missing stop or a wrong rule is named before anything is sent", async ({ page }) => {
  const calls = await open(page);
  await section(page).locator(".auto-new-btn").click();
  await page.locator("#auto-name").fill("No stop");
  await page.locator("#auto-stopPct").fill("");
  await section(page).locator(".auto-start").click();
  await expect(section(page).locator(".auto-new .alerts-problem")).toContainText(
    "Every session needs a stop",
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
  await expect(row(page, "pss_b").locator('[data-action="resume"]')).toBeDisabled();
});

test("A3 without signed limits says so and cannot start", async ({ page }) => {
  await open(page);
  await section(page).locator(".auto-new-btn").click();
  await section(page).locator('input[name=level][value="A3"]').check();
  const note = section(page).locator(".auto-mandate");
  await expect(note).toHaveAttribute("data-state", "missing");
  await expect(note).toContainText("no signed A3 limits for a Glot bot on XAUUSD");
  await expect(note.locator(".auto-sign-limits")).toHaveText("Sign A3 limits with passkey");
  await expect(section(page).locator(".auto-start")).toBeDisabled();
});

test("A3 with signed limits sends the mandate", async ({ page }) => {
  const m = {
    id: "m9",
    decider: "bot:x",
    symbols: ["XAUUSD"],
    maxRiskPct: 1,
    maxOpen: 3,
    dailyLossPct: 3,
    pauseDrawdownPct: 8,
    endsAt: Date.UTC(2027, 0, 4),
  };
  const calls = await open(page, { mandates: [m] });
  await expect(section(page).locator(".auto-limit")).toContainText("risk per order 1.00%");
  await section(page).locator(".auto-new-btn").click();
  await page.locator("#auto-name").fill("Within limits");
  await section(page).locator('input[name=level][value="A3"]').check();
  await expect(section(page).locator(".auto-mandate")).toHaveAttribute("data-state", "ok");
  await section(page).locator(".auto-start").click();
  await expect.poll(() => calls.posts.length).toBe(1);
  expect(calls.posts[0]!.body).toMatchObject({ level: "A3", mandateId: "m9" });
});

test("stop needs a 1 s hold; stop all pauses running sessions", async ({ page }) => {
  const calls = await open(page);
  const stop = `tr[data-session="pss_b"] [data-action="stop"]`;
  await hold(page, stop, 300);
  await page.waitForTimeout(300);
  expect(calls.posts).toEqual([]);
  await hold(page, stop, 1_150);
  await expect
    .poll(() => calls.posts.map((c) => c.path))
    .toEqual(["account/paper/sessions/pss_b/stop"]);
  await expect(row(page, "pss_b")).toContainText("Stopped");
  await hold(page, ".auto-stop-all", 1_150);
  await expect.poll(() => calls.posts.at(-1)?.path).toBe("account/paper/sessions/pss_a/pause");
  await expect(page.locator(".toast").last()).toContainText("Open positions stay open.");
});

for (const theme of ["dark", "light"] as const) {
  test(`automation has no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await open(page, { stopped: true });
    await section(page).locator(".auto-new-btn").isDisabled();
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
    await check("overview");
    await row(page, "pss_a").locator(".auto-link").click();
    await check("session view");
  });

  test(`new session form has no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await open(page);
    await section(page).locator(".auto-new-btn").click();
    await section(page).locator('input[name=level][value="A3"]').check();
    const r = await new AxeBuilder({ page })
      .include(".auto-new")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
  });
}
