// A2 proposals (C15 proposal card, K5): pending cards in Automation and the Inbox with side,
// prices, gate verdict and a countdown; Approve behind a 1 s hold, Reject, and every refusal of
// the approve route in words. TradeGlot ID is mocked; no live host is asked and nothing is sent
// to a venue (approving fills on the paper account on TradeGlot's servers).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mockProposals, proposal } from "./approve-helpers";
import { gotoAuto, mockId, section } from "./auto-helpers";
import { hold } from "./paper-helpers";

const card = (page: Page, id: string) => section(page).locator(`.prop-item[data-proposal="${id}"]`);

async function open(
  page: Page,
  list: Record<string, unknown>[],
  answers: Record<string, [number, unknown]> = {},
) {
  await mockId(page);
  const m = await mockProposals(page, list, answers);
  await gotoAuto(page);
  return m;
}

test("shows a pending proposal with prices, gate, countdown and the waiting tile", async ({
  page,
}) => {
  await open(page, [proposal("p1"), proposal("p2", { side: "SELL", symbol: "XAUUSD" })]);
  const c = card(page, "p1");
  await expect(c.locator(".prop-side")).toHaveText("Buy 0.01 BTCUSDT at 97,380.00");
  await expect(c.locator(".prop-side")).toHaveAttribute("data-side", "buy");
  await expect(card(page, "p2").locator(".prop-side")).toHaveAttribute("data-side", "sell");
  await expect(c.locator(".prop-details")).toHaveText(
    "Stop 95,900.00 · Target 99,000.00 · risk 0.15%",
  );
  await expect(c.locator(".prop-reason")).toHaveText("Why: ma cross up");
  await expect(c.locator(".prop-gate")).toHaveAttribute("data-ok", "true");
  await expect(c.locator(".prop-left time")).toHaveText(/^1[34]:\d\d$/);
  await expect(c.locator(".auto-badge[data-kind=paper]")).toBeVisible();
  const tile = section(page).locator('.pf-tile[data-tile="proposals"]');
  await expect(tile).toBeVisible();
  await expect(tile.locator(".pf-tile-value")).toHaveText("2");
});

test("approve needs a 1 s hold and fills on paper", async ({ page }) => {
  const m = await open(page, [proposal("p1")]);
  const approve = `.auto-section .prop-item[data-proposal="p1"] .prop-approve`;
  await hold(page, approve, 300);
  await page.waitForTimeout(300);
  expect(m.decisions).toEqual([]);
  await hold(page, approve, 1_150);
  await expect.poll(() => m.decisions).toEqual(["account/proposals/p1/approve"]);
  await expect(page.locator(".toast").last()).toHaveText("Approved: filled on paper at 97,400.00.");
  await expect(card(page, "p1")).toHaveCount(0);
  await expect(section(page).locator(".auto-proposals .auto-empty")).toContainText(
    "No proposals waiting.",
  );
});

test("reject is one press", async ({ page }) => {
  const m = await open(page, [proposal("p1")]);
  await card(page, "p1").locator(".prop-reject").click();
  await expect.poll(() => m.decisions).toEqual(["account/proposals/p1/reject"]);
  await expect(page.locator(".toast").last()).toHaveText("Proposal rejected.");
  await expect(card(page, "p1")).toHaveCount(0);
});

const ERRORS: [string, number, Record<string, unknown>, string, "toast" | "card"][] = [
  ["gone", 404, { error: "not_found" }, "This proposal is gone.", "toast"],
  ["decided", 409, { error: "not_pending", state: "rejected" }, "already decided", "toast"],
  ["expired", 409, { error: "expired" }, "expired before it was approved", "toast"],
  ["busy", 409, { error: "paper_busy" }, "Your paper account changed", "card"],
  ["stopped", 423, { error: "automation_stopped" }, "TradeGlot has stopped automation", "card"],
  ["no price", 503, { error: "price_unavailable" }, "No fresh TradeGlot reference price", "card"],
  [
    "gate",
    422,
    { error: "gate_refused", reasons: [{ code: "MAX_OPEN", message: "3 orders are open." }] },
    "Approved, then blocked by your money rules: 3 orders are open.",
    "toast",
  ],
];

for (const [name, status, body, text, where] of ERRORS) {
  test(`approve refused: ${name} (${status})`, async ({ page }) => {
    await open(page, [proposal("p1")], { p1: [status, body] });
    await hold(page, `.auto-section .prop-item[data-proposal="p1"] .prop-approve`, 1_150);
    if (where === "toast") {
      await expect(page.locator(".toast").last()).toContainText(text);
      await expect(card(page, "p1")).toHaveCount(0);
    } else {
      await expect(card(page, "p1").locator(".prop-problem")).toContainText(text);
      await expect(card(page, "p1").locator(".prop-approve")).toBeEnabled();
    }
  });
}

test("the countdown runs out and turns the buttons off", async ({ page }) => {
  await open(page, [proposal("p1", {}, 4_000)]);
  const c = card(page, "p1");
  await expect(c.locator(".prop-left time")).toHaveText(/^0:0[1-4]$/);
  await expect(c).toHaveAttribute("data-expired", "true", { timeout: 8_000 });
  await expect(c.locator(".prop-left-label")).toHaveText("Expired");
  await expect(c.locator(".prop-reject")).toBeDisabled();
  await expect(c.locator(".prop-approve")).toBeDisabled();
});

test("the inbox lists new pending proposals with their cards", async ({ page }) => {
  await open(page, [proposal("p1")]);
  await page.locator('.trader-rail-item[data-section="assistant"]').click();
  await page.goto(`${page.url().split("#")[0]}#trade/assistant/inbox`);
  const row = page.locator(".inbox-view .inbox-row").first();
  await expect(row).toContainText("Proposal waiting: buy 0.01 BTCUSDT");
  await expect(row.locator(".inbox-badge")).toHaveText("Approve");
  const inboxCard = page.locator('.inbox-view .prop-item[data-proposal="p1"]');
  await expect(inboxCard).toBeVisible();
  await inboxCard.locator(".prop-reject").click();
  await expect(page.locator(".toast").last()).toHaveText("Proposal rejected.");
  await expect(page.locator(".inbox-tab[data-tab=needs]")).toHaveText("Needs you (0)");
});

for (const theme of ["dark", "light"] as const) {
  test(`proposal cards have no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await open(page, [
      proposal("p1"),
      proposal("p2", {
        side: "SELL",
        gate: {
          ok: false,
          reasons: [{ code: "X", message: "Blocked" }],
          risk: null,
          riskPct: null,
        },
      }),
    ]);
    const r = await new AxeBuilder({ page })
      .include(".auto-proposals")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
  });
}
