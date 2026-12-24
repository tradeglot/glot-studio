// FxBookCopy accounts opened with an ID and a pass: the form (hidden pass, wrong pass), the live view of
// a view pass (no order link) and of a trade pass (links to the signing page only), and removal.
// TradeGlot ID is mocked; nothing is sent to a venue.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { hold, home } from "./paper-helpers";

const PASS = "V-ABCD-EFGH-JKLM-NPQR";
const account = (no: string, kind: "view" | "trade") => ({
  venue: "fxbookcopy",
  no,
  kind,
  addedAt: 1,
  balance: "3000",
  equity: "3010.5",
  floating: "10.5",
  marginFree: "2900",
});
const order = {
  id: "7",
  symbol: "XAUUSD",
  side: "BUY",
  lots: "0.02",
  entry: "4116.40",
  stop: "4098",
  target: null,
  exit: null,
  pnl: "10.5",
  openedAt: 1,
  closedAt: null,
};

async function open(page: Page, o: { realOrders?: boolean; start?: unknown[] } = {}) {
  const mock = {
    accounts: o.start ?? [],
    posts: [] as unknown[],
    deletes: 0,
    reads: 0,
    gone: false,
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
  await page.route("**/api/account/profile", (r) => r.fulfill({ json: { country: "VN" } }));
  await page.route("https://id.tradeglot.com/countries/VN", (r) =>
    r.fulfill({
      json: { realA01: true, realA2: true, realA3: false, realOrders: o.realOrders ?? true },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.route("**/api/account/pass-accounts", (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: { accounts: mock.accounts } });
    const body = r.request().postDataJSON() as { no: string; pass: string };
    mock.posts.push(body);
    if (body.pass === "wrong") return r.fulfill({ status: 422, json: { error: "pass_wrong" } });
    const a = account(body.no, body.pass.startsWith("T") ? "trade" : "view");
    mock.accounts = [a];
    return r.fulfill({ status: 201, json: { account: a } });
  });
  await page.route("**/api/account/pass-accounts/*", (r) => {
    mock.deletes++;
    mock.accounts = [];
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/account/real/fxbookcopy/history?*", (r) => {
    mock.reads++;
    if (mock.gone) return r.fulfill({ status: 409, json: { error: "not_linked" } });
    return r.fulfill({ json: { account: account("1", "view"), open: [order], closed: [] } });
  });
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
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

test("adds an account with a view pass from the account menu and watches it", async ({ page }) => {
  const mock = await open(page);
  await page.locator(".account-chip").click();
  await page.locator(".chip-pass").click();
  const form = page.locator(".ac-pass-form");
  await expect(form).toBeVisible();
  const pass = form.locator("#ac-pass");
  await expect(pass).toHaveAttribute("type", "password");
  await form.getByRole("button", { name: "Show" }).click();
  await expect(pass).toHaveAttribute("type", "text");
  await axe(page, ".ac-venue");

  await form.getByRole("button", { name: "Connect" }).click();
  await expect(form.locator(".ac-result")).toHaveText(/Enter the account ID/);
  expect(mock.posts).toEqual([]);
  await form.locator("#ac-pass-no").fill("2391740");
  await pass.fill("wrong");
  await form.getByRole("button", { name: "Connect" }).click();
  await expect(form.locator(".ac-result")).toHaveText("The ID or pass is not right.");
  await pass.fill(PASS);
  await pass.press("Enter");

  const dialog = page.locator("dialog.ac-pass-dialog");
  await expect(dialog).toContainText("3,010.50 USD");
  await expect(dialog.locator("tr[data-order]")).toHaveCount(1);
  await expect(dialog.locator(".ac-real-go")).toHaveCount(0);
  await expect(dialog).toContainText("A view pass only watches");
  expect(mock.posts.at(-1)).toEqual({ venue: "fxbookcopy", no: "2391740", pass: PASS });
  await expect(pass).toHaveValue("");
  await axe(page, "dialog[open]");
  await expect.poll(() => mock.reads, { timeout: 10_000 }).toBeGreaterThan(1);
  mock.gone = true;
  await expect(dialog.getByRole("alert")).toContainText("changed or removed the pass", {
    timeout: 10_000,
  });
  await dialog.getByRole("button", { name: "Close" }).click();
  const seen = mock.reads;
  await page.waitForTimeout(3500);
  expect(mock.reads).toBe(seen);
});

test("a trade pass links to the signing page for that account; removal needs a hold", async ({
  page,
}) => {
  const mock = await open(page, { start: [account("555", "trade")] });
  await page.locator('.trader-rail-item[data-section="account"]').click();
  const row = page.locator('tr[data-conn="fxbookcopy-555"]');
  await expect(row).toContainText("Real · trade");
  await row.locator(".ac-pass-view").click();
  const dialog = page.locator("dialog.ac-pass-dialog");
  await expect(dialog).toContainText("REAL MONEY");
  const buy = dialog.locator('.ac-real-go[data-side="BUY"]');
  await expect(buy).toHaveAttribute(
    "href",
    "https://id.tradeglot.com/sign/order?s=XAUUSD&side=BUY&a=555&lang=en",
  );
  await dialog.locator("#ac-pass-symbol").fill("a b");
  await expect(buy).not.toHaveAttribute("href", /./);
  await axe(page, "dialog[open]");
  await dialog.getByRole("button", { name: "Close" }).click();
  await hold(page, 'tr[data-conn="fxbookcopy-555"] .ac-remove', 1200);
  await expect.poll(() => mock.deletes).toBe(1);
  await expect(row).toHaveCount(0);
});

test("real orders off: a trade pass can still watch, with no order link", async ({ page }) => {
  await open(page, { realOrders: false, start: [account("555", "trade")] });
  await page.locator('.trader-rail-item[data-section="account"]').click();
  await page.locator('tr[data-conn="fxbookcopy-555"] .ac-pass-view').click();
  const dialog = page.locator("dialog.ac-pass-dialog");
  await expect(dialog.locator(".ac-pass-off")).toBeVisible();
  await expect(dialog.locator(".ac-real-go")).toHaveCount(0);
});
