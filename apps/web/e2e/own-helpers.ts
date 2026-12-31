// TradeGlot ID mocked for the desk with the person's own accounts: one MT5 demo account that trades, one
// real MT5 account, one real FxBookCopy account and one exchange. Nothing leaves the machine; the
// signing pages are only compared as addresses, never opened.
import { expect, type Page } from "@playwright/test";
import { MARKET, home } from "./paper-helpers";

type Row = Record<string, string | number | null>;

export interface OwnMock {
  /** Every POST to the demo account, in order. */
  orders: { path: string; body: Record<string, unknown> }[];
  positions: Row[];
}

const demo = { id: "mt5_d", server: "Demo-Server", no: "10011640", kind: "trade", money: "demo" };
const real = { id: "mt5_r", server: "Broker-Live", no: "7700123", kind: "trade", money: "real" };
const position: Row = {
  ticket: "900",
  symbol: "XAUUSD",
  side: "BUY",
  lots: "0.10",
  entry: "4110.00",
  price: "4116.40",
  stop: "4100.00",
  target: "4140.00",
  profit: "64.00",
};
const waiting: Row = {
  ticket: "901",
  symbol: "EURUSD",
  side: "SELL",
  type: "limit",
  lots: "0.20",
  price: "1.18000",
  now: "1.17100",
  stop: "1.18500",
  target: "1.17000",
};

export async function openOwn(
  page: Page,
  o: { lang?: string; query?: string; hash?: string } = {},
): Promise<OwnMock> {
  const mock: OwnMock = { orders: [], positions: [{ ...position }] };
  const user = { id: "u1", email: "a@example.com", displayName: "Ada", avatarUrl: null };
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("https://id.tradeglot.com/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: {
        user: { ...user, tier: "free" },
        providers: ["github"],
        signInOrigin: "https://id.tradeglot.com",
      },
    }),
  );
  await page.route("**/api/account/mt5-accounts", (r) =>
    r.fulfill({ json: { on: true, servers: ["Demo-Server"], accounts: [demo, real] } }),
  );
  await page.route("**/api/account/pass-accounts", (r) =>
    r.fulfill({
      json: { accounts: [{ venue: "fxbookcopy", no: "3400123", kind: "trade", equity: "512.40" }] },
    }),
  );
  await page.route("**/api/account/venue-values", (r) =>
    r.fulfill({
      json: {
        venues: [
          {
            venue: "okx",
            name: "OKX",
            equity: "1200.50",
            balances: [{ asset: "USDT", free: "1200.50", locked: "0", value: "1200.50" }],
          },
        ],
      },
    }),
  );
  for (const a of [demo, real]) {
    const base = `**/api/account/mt5-accounts/${a.id}`;
    await page.route(base, (r) =>
      r.fulfill({
        json: {
          account: a,
          live: {
            balance: "10000.00",
            equity: "10064.00",
            currency: "USD",
            waiting: 1,
            positions: mock.positions,
            orders: [waiting],
          },
        },
      }),
    );
    await page.route(`${base}/history`, (r) =>
      r.fulfill({
        json: {
          closed: [
            { ...position, ticket: "880", exit: "4105.00", profit: "-50.00", closedAt: Date.now() },
          ],
        },
      }),
    );
    await page.route(`${base}/quotes?**`, (r) => {
      const symbol = new URL(r.request().url()).searchParams.get("symbols");
      return r.fulfill({
        json: { quotes: [{ symbol, bid: "99.90", ask: "100.10", at: Date.now(), unit: 1 }] },
      });
    });
    await page.route(
      new RegExp(`/api/account/mt5-accounts/${a.id}/(?!history|quotes)\\w+$`),
      (r) => {
        const path = r.request().url().split("/").at(-1)!;
        mock.orders.push({ path: `${a.id}/${path}`, body: r.request().postDataJSON() });
        if (path === "close") mock.positions = [];
        return r.fulfill({ json: { order: { state: "done", code: 10009, ticket: "902" } } });
      },
    );
  }
  await page.addInitScript(
    ([lang]) => {
      localStorage.setItem("glot-studio.role", "trader");
      if (lang) localStorage.setItem("glot-studio.lang", lang);
    },
    [o.lang ?? ""],
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${home}${o.query ?? ""}${o.hash ?? ""}`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".chart-data").selectOption(MARKET, { force: true });
  return mock;
}

/** Picks an account in the top bar's menu. */
export async function choose(page: Page, key: string): Promise<void> {
  await page.locator(".account-chip").click();
  await page.locator(`.chip-own[data-key="${key}"]`).click();
}
