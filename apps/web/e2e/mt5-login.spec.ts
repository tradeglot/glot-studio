// MT5 demo accounts signed in to with number and password: the form (hidden password, wrong password), a
// demo order by hold, the change of its levels, its close, the view password without any order control,
// and nothing offered while the service is off. TradeGlot ID is mocked; no MT5 server is reached.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { hold, home } from "./paper-helpers";

const account = (kind: "view" | "trade") => ({
  id: "mt5_a1",
  server: "MetaQuotes-Demo",
  no: "117000001",
  kind,
});
type Position = Record<string, string | null>;

async function open(page: Page, o: { on?: boolean; start?: unknown[]; lost?: boolean } = {}) {
  const mock = {
    accounts: o.start ?? [],
    positions: [] as Position[],
    logins: [] as unknown[],
    orders: [] as { path: string; body: Record<string, unknown> }[],
  };
  const user = {
    id: "u1",
    email: "a@example.com",
    displayName: "Ada",
    avatarUrl: null,
    tier: "free",
  };
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/me", (r) =>
    r.fulfill({ json: { user, providers: ["github"], signInOrigin: "https://id.tradeglot.com" } }),
  );
  await page.route("**/api/account/mt5-accounts", (r) => {
    if (r.request().method() !== "POST")
      return r.fulfill({
        json: { on: o.on ?? true, servers: ["MetaQuotes-Demo"], accounts: mock.accounts },
      });
    const body = r.request().postDataJSON() as { pass: string };
    mock.logins.push(body);
    if (body.pass === "wrong")
      return r.fulfill({ status: 422, json: { error: "mt5_wrong_password" } });
    mock.accounts = [account("trade")];
    return r.fulfill({ status: 201, json: { account: account("trade") } });
  });
  await page.route("**/api/account/mt5-accounts/mt5_a1", (r) => {
    if (r.request().method() === "DELETE") {
      mock.accounts = [];
      return r.fulfill({ json: { ok: true } });
    }
    const live = { balance: "10000.00", equity: "10001.00", currency: "USD", waiting: 0 };
    return r.fulfill({
      json: { account: account("trade"), live: { ...live, positions: mock.positions } },
    });
  });
  await page.route("**/api/account/mt5-accounts/mt5_a1/*", (r) => {
    const path = r.request().url().split("/").at(-1)!;
    const body = r.request().postDataJSON() as Record<string, string | null>;
    mock.orders.push({ path, body });
    if (o.lost) return r.abort();
    if (path === "open")
      mock.positions = [
        {
          ticket: "900",
          symbol: body.symbol!,
          side: body.side!,
          lots: body.lots!,
          entry: "1.17000",
          price: "1.17100",
          stop: body.stop!,
          target: body.target!,
          profit: "1.00",
        },
      ];
    if (path === "levels")
      Object.assign(mock.positions[0]!, { stop: body.stop, target: body.target });
    if (path === "close") mock.positions = [];
    return r.fulfill({ json: { order: { state: "done", code: 10009, ticket: "900" } } });
  });
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator('.trader-rail-item[data-section="account"]').click();
  return mock;
}

const axe = async (page: Page, scope: string) => {
  const r = await new AxeBuilder({ page })
    .include(scope)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
};

test("signs in, places a demo order, changes its levels and closes it", async ({ page }) => {
  const mock = await open(page);
  await page.locator(".ac-add").click();
  await page.locator('.ac-venue-card[data-venue="mt5login"]').click();
  const form = page.locator(".ac-mt5-form");
  const pass = form.locator("#ac-mt5-pass");
  await expect(pass).toHaveAttribute("type", "password");
  await axe(page, ".ac-venue");
  await form.locator("#ac-mt5-no").fill("117000001");
  await pass.fill("wrong");
  await pass.press("Enter");
  await expect(form.locator(".ac-result")).toHaveText("The number or password is not right.");
  await pass.fill("T-pass1!");
  await pass.press("Enter");
  expect(mock.logins.at(-1)).toEqual({
    server: "MetaQuotes-Demo",
    no: "117000001",
    pass: "T-pass1!",
  });

  const desk = page.locator("dialog.ac-mt5-desk");
  await expect(desk).toContainText("10,001.00 USD");
  await expect(desk.locator(".ac-demo")).toHaveText("DEMO");
  await expect(pass).toHaveValue("");
  await desk.locator("#ac-mt5-stop").fill("1.16");
  await desk.locator('.ac-mt5-go[data-side="BUY"]').click();
  expect(mock.orders).toEqual([]); // a short click sends nothing
  await hold(page, '.ac-mt5-go[data-side="BUY"]', 700);
  const row = desk.locator('tr[data-ticket="900"]');
  await expect(row).toContainText("EURUSD");
  const { ref, ...sent } = mock.orders[0]!.body;
  expect(ref).toMatch(/^[\w-]{16,64}$/);
  expect(sent).toEqual({ symbol: "EURUSD", side: "BUY", lots: "0.01", stop: "1.16", target: null });
  await axe(page, "dialog[open]");

  await row.locator(".ac-mt5-change").click();
  await desk.locator("#ac-mt5-new-target").fill("1.2");
  await desk.getByRole("button", { name: "Save" }).click();
  await expect(row).toContainText("1.2");
  await expect(desk.locator("#ac-mt5-new-target")).toHaveCount(0);
  await hold(page, 'tr[data-ticket="900"] .ac-mt5-close', 700);
  await expect(desk).toContainText("No open positions.");
  expect(mock.orders.map((x) => x.path)).toEqual(["open", "levels", "close"]);
  expect(new Set(mock.orders.map((x) => x.body.ref)).size).toBe(3);

  await desk.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator(".ac-back").click();
  await hold(page, 'tr[data-conn="mt5_a1"] .ac-remove', 1200);
  await expect(page.locator('tr[data-conn="mt5_a1"]')).toHaveCount(0);
});

test("a lost answer says to look at the positions; a view password has no order control", async ({
  page,
}) => {
  const mock = await open(page, { start: [account("trade")], lost: true });
  await page.locator(".ac-mt5-open").click();
  await hold(page, '.ac-mt5-go[data-side="SELL"]', 700);
  await expect(page.locator("dialog.ac-mt5-desk .ac-result")).toContainText(
    "may have gone through",
  );
  expect(mock.orders).toHaveLength(1);

  await open(page, { start: [account("view")] });
  await page.locator(".ac-mt5-open").click();
  const desk = page.locator("dialog.ac-mt5-desk");
  await expect(desk).toContainText("A view password only watches");
  await expect(desk.locator(".ac-mt5-go")).toHaveCount(0);
});

test("switched off: nothing is offered and a kept account can only be removed", async ({
  page,
}) => {
  await open(page, { on: false, start: [account("trade")] });
  const row = page.locator('tr[data-conn="mt5_a1"]');
  await expect(row).toContainText("Switched off for now");
  await expect(row.locator(".ac-mt5-open")).toHaveCount(0);
  await expect(row.locator(".ac-remove")).toHaveCount(1);
  await page.locator(".ac-add").click();
  await expect(page.locator('.ac-venue-card[data-venue="mt5"]')).toHaveCount(1);
  await expect(page.locator('.ac-venue-card[data-venue="mt5login"]')).toHaveCount(0);
});
