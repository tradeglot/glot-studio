// TradingView alerts in Add connection: make the address (shown once), copy it and the message,
// recent alerts with their outcome, remove behind a hold; and the label on the draft an alert made.
// TradeGlot ID is mocked; nothing is sent to TradingView or a venue.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { json, mockProposals, proposal } from "./approve-helpers";
import { gotoAuto, mockId, section as auto } from "./auto-helpers";
import { hold, home } from "./paper-helpers";

const URL_1 = `https://id.tradeglot.com/hook/tradingview/${"a".repeat(43)}`;
const section = (page: Page) => page.locator(".trader-section.ac-section");
const EVENTS = [
  { id: "e1", at: 1_790_000_000_000, text: '{"side":"buy"}', state: "drafted", error: null },
  { id: "e2", at: 1_790_000_000_000, text: "", state: "refused", error: "stop_required" },
  { id: "e3", at: 1_790_000_000_000, text: "", state: "refused", error: "NEW_CODE" },
];

async function open(page: Page, on: boolean) {
  const posts: unknown[] = [];
  let source: unknown = on ? { createdAt: 1, lastAt: null, passphrase: true } : null;
  await mockId(page);
  await page.route("**/api/account/alert-source", (r) => {
    const method = r.request().method();
    if (method === "POST") {
      posts.push(r.request().postDataJSON());
      source = { createdAt: 2, lastAt: null, passphrase: true };
      return json(r, { url: URL_1, source }, 201);
    }
    if (method === "DELETE") source = null;
    return json(r, method === "DELETE" ? { ok: true } : { source, events: on ? EVENTS : [] });
  });
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator('.trader-rail-item[data-section="account"]').click();
  return posts;
}

test("create an address with a passphrase: shown once, never stored in the browser", async ({
  page,
}) => {
  const posts = await open(page, false);
  const s = section(page);
  await expect(s.locator('tr[data-conn="tradingview"]')).toHaveCount(0);
  await s.locator(".ac-add").click();
  await s.locator('.ac-venue-card[data-venue="tradingview"]').click();
  await expect(s.locator(".ac-alerts")).toContainText("never places an order by itself");
  await s.locator("#ac-alert-pass").fill("short");
  await s.locator(".ac-alert-create").click();
  await expect(s.locator(".ac-result")).toContainText("8 to 64 characters");
  expect(posts).toEqual([]);
  await s.locator("#ac-alert-pass").fill("blue river 7");
  await s.locator(".ac-alert-create").click();
  await expect(s.locator("#ac-alert-url")).toHaveValue(URL_1);
  expect(posts).toEqual([{ passphrase: "blue river 7" }]);
  await expect(s.locator("#ac-alert-message")).toHaveValue(/"passphrase": "blue river 7"/);
  await s.locator('input[value="strategy"]').check();
  await expect(s.locator("#ac-alert-message")).toHaveValue(/strategy\.market_position/);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain("hook/tradingview");
  expect(stored).not.toContain("blue river");
  await s.locator(".ac-back").click();
  await expect(s.locator('tr[data-conn="tradingview"]')).toContainText("Linked");
});

for (const theme of ["dark", "light"] as const)
  test(`an active address: outcomes in words, remove needs a hold, WCAG AA (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await open(page, true);
    const s = section(page);
    await s.locator('tr[data-conn="tradingview"]').getByRole("button", { name: "Manage" }).click();
    await expect(s.locator("#ac-alert-url")).toHaveCount(0);
    await expect(s.locator(".ac-alert-result")).toHaveText([
      "Draft made",
      "Refused: stop or stop_pct is missing",
      "Refused: NEW_CODE",
    ]);
    const axe = await new AxeBuilder({ page })
      .include(".ac-connect")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join()}`)).toEqual([]);
    if (process.env.SHOT) await s.screenshot({ path: `${process.env.SHOT}-${theme}.png` });
    await hold(page, ".ac-alert-remove", 1_150);
    await expect(s.locator(".ac-result")).toContainText("Address removed");
    await expect(s.locator(".ac-alert-create")).toHaveText("Create webhook address");
  });

test("a draft from an alert is labelled TradingView alert", async ({ page }) => {
  await mockId(page);
  await mockProposals(page, [
    proposal("p1", { source: "assistant", sessionId: null, clientId: "tradingview" }),
    proposal("p2", { source: "assistant", sessionId: null, clientId: "tgc_1" }),
  ]);
  await gotoAuto(page);
  const label = (id: string) =>
    auto(page).locator(`[data-proposal="${id}"] .auto-badge[data-kind=decider]`);
  await expect(label("p1")).toHaveText("TradingView alert");
  await expect(label("p2")).toHaveText("Assistant");
});
