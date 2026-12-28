// Changing and deleting a bot, and a real-money bot that is only turned on by holding under a gold label.
// TradeGlot ID is mocked.
import { expect, test } from "@playwright/test";
import { openOwn } from "./own-helpers";
import { hold } from "./paper-helpers";

test("changes one number, deletes a stopped bot, and holds to turn a real one on", async ({
  page,
}) => {
  const rule = { type: "ma_cross", fast: 9, slow: 21 };
  const config = { riskPct: 0.5, maxPositions: 2, stopPct: 1, targetPct: null, rule };
  const bot = { kind: "glot", symbol: "XAUUSD", timeframe: "M15", level: "A2", config };
  let sessions = [
    { ...bot, id: "p1", name: "Gold", state: "running", createdAt: 3 },
    { ...bot, id: "p2", name: "Old", state: "stopped", createdAt: 2 },
    { ...bot, id: "p3", name: "Live", state: "paused", account: "real", accountNo: "77" },
  ];
  const calls: { method: string; path: string; body: unknown }[] = [];
  await openOwn(page);
  await page.route("**/api/account/paper/sessions", (r) =>
    r.fulfill({ json: { sessions, maxRunning: 5 } }),
  );
  await page.route("**/api/account/paper/sessions/**", (r) => {
    const q = r.request();
    if (q.method() === "GET") return r.fulfill({ json: { journal: [] } });
    const path = q.url().split("/sessions/")[1]!;
    calls.push({ method: q.method(), path, body: q.postDataJSON() });
    if (q.method() === "DELETE") sessions = sessions.filter((s) => s.id !== path);
    return r.fulfill({ json: { session: sessions[0], deleted: path } });
  });
  await page.locator('.trader-rail-item[data-section="auto"]').click();

  await page.locator('[data-session="p1"] .auto-link').click();
  await page.locator('.auto-view [data-action="edit"]').click();
  const dialog = page.locator("dialog.auto-edit");
  await dialog.locator("input[name=riskPct]").fill("9");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.locator(".alerts-problem")).not.toBeEmpty();
  expect(calls).toEqual([]);
  await dialog.locator("input[name=riskPct]").fill("0.25");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls).toEqual([{ method: "PUT", path: "p1", body: { riskPct: 0.25 } }]);

  const real = page.locator('[data-session="p3"]');
  await expect(real.locator('[data-kind="real"]')).toHaveText("Real 77");
  await expect(real.locator(".auto-switch")).toHaveCount(0);
  await real.locator("[data-action=resume]").click();
  expect(calls).toHaveLength(1); // a short press does nothing

  await page.locator(".auto-stopped summary").click();
  await page.locator('[data-session="p2"] .auto-link').click();
  await hold(page, '.auto-view [data-action="delete"]', 1200);
  await expect(page.locator('[data-session="p2"]')).toHaveCount(0);
  expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "p2" });
});
