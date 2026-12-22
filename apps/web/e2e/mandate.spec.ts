// Sign A3 limits (C17): the dialog opened from the new session form, prefilled from it, with plain
// terms, the Paper badge, the risk checkbox and a real passkey assertion from a CDP virtual
// authenticator over the challenge TradeGlot ID gives; no passkey, refusals, sign again and
// revoke. TradeGlot ID is mocked; no live host is asked and nothing is sent to a venue.
import { createHash, verify } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CHALLENGE, mockMandates, virtualPasskey, type MandateOpts } from "./approve-helpers";
import { gotoAuto, mockId, section } from "./auto-helpers";

const dialog = (page: Page) => page.locator("dialog.mandate-dialog");
const term = (page: Page, key: string) => dialog(page).locator(`[data-term="${key}"] dd`);

async function openDialog(page: Page, o: MandateOpts = {}) {
  await mockId(page);
  const pk = await virtualPasskey(page);
  const m = await mockMandates(page, { credentialId: pk.credentialId, ...o });
  await gotoAuto(page);
  await section(page).locator(".auto-new-btn").click();
  await page.locator("#auto-name").fill("Vàng phiên Âu");
  await page.locator("#auto-riskPct").fill("0.5");
  await section(page).locator('input[name=level][value="A3"]').check();
  await section(page).locator(".auto-sign-limits").click();
  await expect(dialog(page)).toBeVisible();
  return { m, pk };
}

test("signs limits prefilled from the session form with a passkey", async ({ page }) => {
  const { m, pk } = await openDialog(page);
  await expect(dialog(page).locator("h2")).toHaveText("Sign A3 limits for Vang phien Au");
  await expect(dialog(page).locator(".auto-badge[data-kind=paper]")).toHaveText("Paper");
  await expect(term(page, "account")).toHaveText("Paper TradeGlot");
  await expect(term(page, "symbols")).toHaveText("XAUUSD");
  await expect(term(page, "maxRiskPct")).toHaveText("\u2264 0.50%");
  await expect(term(page, "dailyLossPct")).toHaveText("\u2264 3.00%");
  await expect(term(page, "pauseDrawdownPct")).toHaveText("8.00%");
  await expect(term(page, "maxOpen")).toHaveText("\u2264 2");
  await expect(dialog(page)).toContainText("No level can withdraw or move money.");
  await expect(dialog(page)).toContainText("revoke at any time");
  const sign = dialog(page).locator(".mandate-sign");
  await expect(sign).toBeDisabled();
  await dialog(page).locator("#mandate-agree").check();
  await expect(sign).toBeEnabled();
  await sign.click();
  await expect(page.locator(".toast").last()).toContainText("A3 limits signed until");
  await expect(dialog(page)).toHaveCount(0);

  expect(m.challenges).toHaveLength(1);
  const terms = (m.challenges[0] as { terms: Record<string, unknown> }).terms;
  expect(terms).toMatchObject({
    account: "paper",
    decider: "bot:Vang phien Au",
    symbols: ["XAUUSD"],
    maxRiskPct: 0.5,
    dailyLossPct: 3,
    pauseDrawdownPct: 8,
    maxOpen: 2,
  });
  const days = ((terms.endsAt as number) - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(29.9);
  expect(days).toBeLessThanOrEqual(30);
  // The passkey signed the server's challenge: check the assertion as ID would.
  const sent = m.signs[0] as {
    terms: unknown;
    assertion: { ticket: string; response: Record<string, string> };
  };
  expect(sent.terms).toEqual(terms);
  expect(sent.assertion.ticket).toBe("made-up-ticket");
  const res = sent.assertion.response;
  expect(res.id).toBe(pk.credentialId);
  const client = Buffer.from(res.clientDataJSON!, "base64url");
  const parsed = JSON.parse(client.toString()) as { type: string; challenge: string };
  expect(parsed).toMatchObject({ type: "webauthn.get", challenge: CHALLENGE });
  const auth = Buffer.from(res.authenticatorData!, "base64url");
  const signed = Buffer.concat([auth, createHash("sha256").update(client).digest()]);
  expect(verify("sha256", signed, pk.publicKey, Buffer.from(res.signature!, "base64url"))).toBe(
    true,
  );
  // The new mandate now covers the form: A3 can start.
  await expect(section(page).locator(".auto-mandate")).toHaveAttribute("data-state", "ok");
  await expect(section(page).locator(".auto-limit")).toContainText("Vang phien Au");
});

test("without a passkey the dialog explains and links to TradeGlot ID", async ({ page }) => {
  await openDialog(page, { passkeys: 0 });
  const box = dialog(page).locator(".mandate-nokey[data-state=no-passkey]");
  await expect(box).toContainText("you have none yet");
  await expect(box.locator("a")).toHaveAttribute("href", "https://id.tradeglot.com");
  await dialog(page).locator("#mandate-agree").check();
  await expect(dialog(page).locator(".mandate-sign")).toBeDisabled();
  await dialog(page).locator(".mandate-cancel").click();
  await expect(dialog(page)).toHaveCount(0);
});

test("refusals are shown in words and nothing is stored", async ({ page }) => {
  const { m } = await openDialog(page, { challenge: [423, { error: "automation_stopped" }] });
  await dialog(page).locator("#mandate-agree").check();
  await dialog(page).locator(".mandate-sign").click();
  await expect(dialog(page).locator(".mandate-problem")).toHaveText(
    "TradeGlot has stopped automation for now, so limits cannot be signed.",
  );
  expect(m.signs).toEqual([]);
});

test("limits above the money rules cannot be signed", async ({ page }) => {
  await openDialog(page, {
    rules: { maxRiskPct: 1, dailyLossPct: 3, pauseDrawdownPct: 8, maxOpen: 1 },
  });
  // Prefill keeps within the rules: max open 2 in the form becomes 1.
  await expect(term(page, "maxOpen")).toHaveText("\u2264 1");
});

test("sign again and revoke from the signed limits card", async ({ page }) => {
  const { m } = await openDialog(page);
  await dialog(page).locator("#mandate-agree").check();
  await dialog(page).locator(".mandate-sign").click();
  await expect(section(page).locator(".auto-limit")).toBeVisible();
  await section(page).locator(".auto-limit .auto-sign").click();
  await expect(dialog(page).locator("h2")).toHaveText("Sign A3 limits for Vang phien Au");
  await dialog(page).locator("#mandate-days").selectOption("7");
  await expect(dialog(page).locator(".mandate-ends")).toHaveText(/\d\d\/\d\d\/\d{4}/);
  await dialog(page).locator(".mandate-cancel").click();
  await section(page).locator(".auto-limit .auto-revoke").click();
  await expect.poll(() => m.revokes).toEqual(["mdt_new"]);
  await expect(page.locator(".toast").last()).toContainText("Limits revoked.");
  await expect(section(page).locator(".auto-limit")).toHaveCount(0);
});

for (const theme of ["dark", "light"] as const) {
  test(`mandate dialog has no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await openDialog(page, { passkeys: 0 });
    const r = await new AxeBuilder({ page })
      .include("dialog.mandate-dialog")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
  });
}
