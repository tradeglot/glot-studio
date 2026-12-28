// Account section (C21–C24): TradeGlot ID card, connections, the add-a-key form (test, save,
// vault not set up, a key that can withdraw refused), sharing switches with Acme and the
// Trader settings. TradeGlot ID is mocked with page.route; no live host is asked and nothing is
// sent to a venue. Venues are read only: the section has no order button.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { hold, home } from "./paper-helpers";

const KEY = "Ab3".repeat(21) + "x";
const SECRET = "Zz9".repeat(21) + "y";
const NO_POINTS = {
  points: 0,
  held: 0,
  week: { hours: 0, jobs: 0, tokens: 0, points: 0 },
  recent: [],
  waiting: [],
  rule: { days: 7, jobs: 20, percent: 90 },
};
const section = (page: Page) => page.locator(".trader-section.ac-section");
const conn = (page: Page, id: string) => section(page).locator(`tr[data-conn="${id}"]`);
const result = (page: Page) => section(page).locator(".ac-result");

interface IdMock {
  keyPuts: Record<string, unknown>[];
  keyTests: Record<string, unknown>[];
  sharePuts: Record<string, unknown>[];
  deletes: string[];
}

interface Opts {
  vaultOn?: boolean;
  binanceConnected?: boolean;
  linked?: boolean;
  test?: [number, Record<string, unknown>];
  put?: [number, Record<string, unknown>];
  shareFails?: boolean;
}

const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });

async function open(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator('.trader-rail-item[data-section="account"]').click();
  await expect(page).toHaveURL(/#trade\/account$/);
}

async function signedOut(page: Page): Promise<void> {
  await page.route("**/api/account/**", (r) => json(r, { error: "signed_out" }, 401));
  await page.route("**/api/me", (r) => json(r, { user: null, providers: ["github"] }));
  await open(page);
}

async function signedIn(page: Page, o: Opts = {}): Promise<IdMock> {
  const mock: IdMock = { keyPuts: [], keyTests: [], sharePuts: [], deletes: [] };
  const shares = { balance: false, rules: false, lexicon: false, history90d: false };
  await page.route("**/api/account/**", (r) => json(r, {}, 404));
  await page.route("**/api/me", (r) =>
    json(r, {
      user: {
        id: "u1",
        email: "ada@example.com",
        displayName: "Ada",
        avatarUrl: null,
        tier: "free",
      },
      providers: ["google", "github"],
      signInOrigin: "https://id.tradeglot.com",
    }),
  );
  await page.route("https://id.tradeglot.com/countries/VN", (r) =>
    json(r, { country: "VN", realA01: false, realA2: false, realA3: false }),
  );
  await page.route("**/api/account/identities", (r) =>
    json(r, { identities: [{ provider: "google", createdAt: 1 }], passkeys: 2 }),
  );
  await page.route("**/api/account/profile", (r) => json(r, { country: "VN" }));
  await page.route("**/api/account/mandates", (r) => json(r, { active: [], past: [] }));
  await page.route("**/api/account/venues", (r) =>
    json(r, {
      venues: [
        {
          id: "coinbase",
          name: "Coinbase",
          kind: "oauth",
          on: false,
          connected: false,
          level: "A0",
        },
        {
          id: "binance",
          name: "Binance",
          kind: "key",
          on: o.vaultOn ?? true,
          connected: o.binanceConnected ?? false,
          level: "A0",
        },
      ],
    }),
  );
  await page.route("**/api/account/partners", (r) =>
    json(r, {
      partners: o.linked === false ? [] : [{ id: "acme", name: "Acme", linkedAt: 1 }],
    }),
  );
  await page.route("**/api/account/partners/acme/shares", (r) => {
    if (r.request().method() !== "PUT") return json(r, { shares, updatedAt: null });
    const body = r.request().postDataJSON() as Record<string, boolean>;
    mock.sharePuts.push(body);
    if (o.shareFails) return json(r, { error: "failed" }, 500);
    Object.assign(shares, body);
    return json(r, { shares, updatedAt: 5 });
  });
  await page.route("**/api/account/venue-keys/binance/test", (r) => {
    mock.keyTests.push(r.request().postDataJSON() as Record<string, unknown>);
    const [status, body] = o.test ?? [
      200,
      { ok: true, venue: "binance", canRead: true, canTrade: false, canWithdraw: false },
    ];
    return json(r, body, status);
  });
  await page.route("**/api/account/venue-keys/binance", (r) => {
    if (r.request().method() === "DELETE") {
      mock.deletes.push("binance");
      return json(r, { ok: true });
    }
    mock.keyPuts.push(r.request().postDataJSON() as Record<string, unknown>);
    const [status, body] = o.put ?? [
      200,
      { ok: true, venue: "binance", name: "Binance", keyHint: "Ab3x" },
    ];
    return json(r, body, status);
  });
  await open(page);
  await expect(section(page).locator(".ac-id-line")).toContainText("Ada");
  return mock;
}

async function openBinance(page: Page): Promise<void> {
  await section(page).locator(".ac-add").click();
  await expect(page).toHaveURL(/#trade\/account\/connect$/);
  await section(page).locator('.ac-venue-card[data-venue="binance"]').click();
  await expect(section(page).locator("#ac-venue-title")).toHaveText(
    "Binance · connect with an API key",
  );
}

async function fillKey(page: Page): Promise<void> {
  await section(page).locator("#ac-apiKey").fill(KEY);
  await section(page).locator("#ac-apiSecret").fill(SECRET);
}

test("signed out: paper account and FxBookCopy only, sign in offered, settings still work", async ({
  page,
}) => {
  await signedOut(page);
  await expect(section(page).locator(".ac-id-line")).toContainText("You are not signed in");
  await expect(section(page).locator(".ac-sign-in")).toBeVisible();
  await expect(section(page).locator(".ac-conn tbody tr")).toHaveCount(2);
  await expect(conn(page, "paper").locator(".ac-badge")).toHaveText("Running");
  await expect(conn(page, "paper").locator(".ac-badge")).toHaveAttribute("data-state", "paper");
  await expect(conn(page, "fxbookcopy").locator("a")).toHaveAttribute("target", "_blank");
  await expect(section(page).locator(".ac-add")).toHaveCount(0);
  await expect(section(page).locator(".ac-share")).toHaveCount(0);
  await expect(section(page).locator(".ac-rules .ac-dl-row")).toHaveCount(6);

  await section(page).locator('.pf-tab[data-tab="settings"]').click();
  await expect(page).toHaveURL(/#trade\/account\/settings$/);
  await expect(section(page).locator('[name="notify-proposals"]')).toBeDisabled();
  await section(page).locator('[name="notify-alerts"]').uncheck();
  const prefs = await page.evaluate(() => localStorage.getItem("glot.trader.prefs.v1"));
  expect(JSON.parse(prefs!).notify.alerts).toBe(false);
  await expect(section(page).locator(".ac-set-security")).toContainText("Sign in to manage");
});

test("signed in: ID card, connections read only, no order buttons, remove needs a hold", async ({
  page,
}) => {
  const mock = await signedIn(page, { binanceConnected: true });
  await expect(section(page).locator(".ac-id-line")).toHaveText(
    "Ada · signed in with Google · passkey on 2 devices",
  );
  await expect(section(page).locator(".ac-id-country")).toHaveText(
    "Country: Vietnam · real money: not switched on in your country",
  );
  await expect(conn(page, "acme").locator(".ac-badge")).toHaveText("Linked");
  await expect(conn(page, "binance").locator(".ac-badge")).toHaveText("Read only");
  await expect(conn(page, "binance").locator("td").nth(2)).toHaveText("A0");
  await expect(conn(page, "binance")).toContainText("no withdrawal permission");
  await expect(conn(page, "mt5").locator(".ac-badge")).toHaveText("Not linked");
  await expect(conn(page, "ibkr")).toHaveCount(0);
  await expect(section(page).getByRole("button", { name: /^(buy|sell|send)/i })).toHaveCount(0);

  await conn(page, "binance").locator(".ac-remove").click();
  // A short click says how long to hold, then the label comes back.
  await expect(conn(page, "binance").locator(".ac-remove")).toHaveText("Hold for 1 seconds");
  await expect(conn(page, "binance").locator(".ac-remove")).toHaveText("Remove");
  expect(mock.deletes).toEqual([]);
  await hold(page, 'tr[data-conn="binance"] .ac-remove', 1200);
  await expect.poll(() => mock.deletes).toEqual(["binance"]);
});

test("a venue where bots trade shows the address to allow and says a bot is signed on its own", async ({
  page,
}) => {
  await signedIn(page);
  await page.route("**/api/account/venues", (r) =>
    r.fulfill({
      json: {
        venues: ["binance", "mexc"].map((id) => ({
          id,
          name: id === "mexc" ? "MEXC" : "Binance",
          kind: "key",
          on: true,
          tradeIp: "203.0.113.7",
        })),
      },
    }),
  );
  await page.reload();
  await openBinance(page);
  const steps = section(page).locator(".ac-steps li");
  await expect(steps.nth(1)).toContainText("Restrict the key to this IP address: 203.0.113.7.");
  await expect(steps.nth(3)).toContainText("only after you sign that bot");
  const a3 = section(page).locator('.ac-level[data-level="A3"]');
  await expect(a3.locator("input")).toBeDisabled();
  await expect(a3.locator(".ac-level-note")).toHaveText("you sign it for each bot");
  // Another venue: its own rights in step 1, the same address in step 2.
  await section(page).locator('[data-venue="mexc"]').click();
  await expect(steps.nth(0)).toContainText("Bots at MEXC trade Futures only.");
  await expect(steps.nth(1)).toContainText("203.0.113.7");
});

test("add a key: warnings shown, Test works, Save clears the fields and never echoes the key", async ({
  page,
}) => {
  const mock = await signedIn(page);
  await openBinance(page);
  await expect(section(page).locator(".ac-refuse")).toHaveText(
    "Keys that can withdraw or transfer funds are refused.",
  );
  await expect(section(page).locator(".ac-steps li").nth(1)).toContainText("IP");
  await expect(section(page).locator(".ac-steps li").nth(3)).toContainText("Start with read only");
  await expect(section(page).locator("#ac-apiSecret")).toHaveAttribute("type", "password");
  await expect(section(page).locator('.ac-level[data-level="A0"] input')).toBeChecked();
  for (const level of ["A1", "A2", "A3"]) {
    const row = section(page).locator(`.ac-level[data-level="${level}"]`);
    await expect(row.locator("input")).toBeDisabled();
    // The reason is the connection, not the person's country.
    await expect(row.locator(".ac-level-note")).toHaveText("not for this connection yet");
  }
  await expect(section(page).locator("#ac-share-key")).not.toBeChecked();

  await fillKey(page);
  await section(page).locator(".ac-test").click();
  await expect(result(page)).toHaveText("Works: reads balances, the key cannot withdraw ✓");
  expect(mock.keyTests).toEqual([{ apiKey: KEY, apiSecret: SECRET }]);

  await section(page).locator("#ac-share-key").check();
  await section(page).locator(".ac-save").click();
  await expect(result(page)).toHaveText(
    "Saved. The key is encrypted in TradeGlot ID and is not shown again.",
  );
  expect(mock.keyPuts).toEqual([{ apiKey: KEY, apiSecret: SECRET }]);
  await expect(section(page).locator("#ac-apiKey")).toHaveValue("");
  await expect(section(page).locator("#ac-apiSecret")).toHaveValue("");
  await expect.poll(() => mock.sharePuts).toEqual([{ balance: true }]);
  const text = await page.locator("body").innerText();
  expect(text).not.toContain(KEY);
  const stored = await page.evaluate(
    () => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }),
  );
  expect(stored).not.toContain(KEY);
  expect(stored).not.toContain(SECRET);
});

test("vault not set up: 503 says so plainly and keeps the form", async ({ page }) => {
  const mock = await signedIn(page, {
    vaultOn: false,
    put: [
      503,
      {
        ok: false,
        error: "vault_off",
        message: "Saving venue API keys is not available yet in TradeGlot.",
      },
    ],
  });
  await openBinance(page);
  await expect(section(page).locator(".ac-vault-off")).toHaveText(
    "Saving keys is not switched on yet. You can still test a key.",
  );
  await fillKey(page);
  await section(page).locator(".ac-save").click();
  await expect(result(page)).toHaveText("Saving keys is not switched on yet.");
  await expect(result(page)).toHaveAttribute("data-tone", "problem");
  expect(mock.keyPuts).toHaveLength(1);
  await expect(section(page).locator("#ac-apiKey")).toHaveValue(KEY);
  await expect(section(page).locator(".ac-save")).toBeEnabled();
});

test("a key that can withdraw is refused with the permission named, not the key", async ({
  page,
}) => {
  await signedIn(page, {
    test: [
      422,
      {
        ok: false,
        error: "unsafe_permissions",
        refused: ["enableWithdrawals"],
        canRead: true,
        canWithdraw: true,
      },
    ],
    put: [422, { ok: false, error: "unsafe_permissions", refused: ["enableWithdrawals"] }],
  });
  await openBinance(page);
  await fillKey(page);
  await section(page).locator(".ac-test").click();
  await expect(result(page)).toHaveText(
    "Refused: this key can move funds out (withdrawals). Turn that off for the key, or create a new read-only key.",
  );
  await section(page).locator(".ac-save").click();
  await expect(result(page)).toContainText("Refused");
  await expect(result(page)).not.toContainText(KEY.slice(0, 12));
});

test("Test checks the key shape first and sends nothing for a malformed key", async ({ page }) => {
  const mock = await signedIn(page);
  await openBinance(page);
  await section(page).locator("#ac-apiKey").fill("not-a-key");
  await section(page).locator("#ac-apiSecret").fill("nope");
  await section(page).locator(".ac-test").click();
  await expect(result(page)).toHaveText(
    "That does not look like an API key and secret for this venue.",
  );
  expect(mock.keyTests).toEqual([]);
  await section(page).locator(".ac-cancel").click();
  await expect(section(page).locator("#ac-apiKey")).toHaveCount(0);
});

test("OKX also asks for the passphrase and explains a key that can trade", async ({ page }) => {
  await signedIn(page);
  const sent: unknown[] = [];
  await page.route("**/api/account/venue-keys/okx/test", (r) => {
    sent.push(r.request().postDataJSON());
    return json(r, { ok: false, error: "not_read_only", refused: ["trade"] }, 422);
  });
  await section(page).locator(".ac-add").click();
  await section(page).locator('.ac-venue-card[data-venue="bybit"]').click();
  await expect(section(page).locator("#ac-passphrase")).toHaveCount(0);
  await section(page).locator('.ac-venue-card[data-venue="okx"]').click();
  const phrase = section(page).locator("#ac-passphrase");
  await expect(phrase).toHaveAttribute("type", "password");
  const [apiKey, apiSecret] = ["0a1b2c3d-0a1b-0a1b-0a1b-0a1b2c3d4e5f", "A1".repeat(16)];
  await section(page).locator("#ac-apiKey").fill(apiKey);
  await section(page).locator("#ac-apiSecret").fill(apiSecret);
  await section(page).locator(".ac-test").click();
  expect(sent).toEqual([]);
  await phrase.fill("my phrase");
  await section(page).locator(".ac-test").click();
  await expect(result(page)).toContainText("create a read-only key");
  expect(sent).toEqual([{ apiKey, apiSecret, passphrase: "my phrase" }]);
});

test("sharing switches: all off by default, each change goes to TradeGlot ID", async ({ page }) => {
  const mock = await signedIn(page);
  const switches = section(page).locator(".ac-share .ac-switch");
  await expect(switches).toHaveCount(4);
  for (const s of await switches.all()) await expect(s).not.toBeChecked();
  await expect(conn(page, "acme")).toContainText("shares nothing");
  await section(page).locator('[data-share="balance"]').check();
  await expect.poll(() => mock.sharePuts).toEqual([{ balance: true }]);
  await expect(section(page).locator('[data-share="balance"]')).toBeChecked();
  await expect(section(page).locator('[data-share="balance"]')).toBeEnabled();
  await section(page).locator('[data-share="balance"]').uncheck();
  await expect.poll(() => mock.sharePuts).toEqual([{ balance: true }, { balance: false }]);
});

test("a sharing switch that cannot be saved turns back", async ({ page }) => {
  await signedIn(page, { shareFails: true });
  // Not check(): the refusal can turn the switch back before check() reads its state.
  await section(page).locator('[data-share="rules"]').click();
  await expect(section(page).locator(".ac-share-status")).toHaveText(
    "The switch could not be saved. Try again in a minute.",
  );
  await expect(section(page).locator('[data-share="rules"]')).not.toBeChecked();
});

test("switches are disabled when Acme is not linked", async ({ page }) => {
  await signedIn(page, { linked: false });
  await expect(conn(page, "acme").locator(".ac-badge")).toHaveText("Not linked");
  await expect(section(page).locator(".ac-share .ac-switch").first()).toBeDisabled();
});

for (const theme of ["dark", "light"] as const) {
  test(`account, add connection and settings have no WCAG AA violations (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await signedIn(page, { binanceConnected: true });
    const check = async (name: string) => {
      const r = await new AxeBuilder({ page })
        .include(".trader-section.ac-section")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        r.violations.map(
          (v) => `${name} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
        ),
      ).toEqual([]);
    };
    await check("account");
    await openBinance(page);
    await check("connect");
    await section(page).locator('.pf-tab[data-tab="settings"]').click();
    await check("settings");
  });
}

for (const theme of ["dark", "light"] as const) {
  test(`a read-only venue's P/L (${theme}): value now, 7 and 30 days, calendar, WCAG AA`, async ({
    page,
  }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    const day = (back: number) =>
      new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
    await signedIn(page, { binanceConnected: true });
    await page.route("**/api/account/venues/binance/days", (r) =>
      json(r, {
        venue: "binance",
        days: [
          { day: day(2), equity: "1800.00", unpriced: [] },
          { day: day(1), equity: "1750.50", unpriced: ["ZZZ"] },
          { day: day(0), equity: "1776.69", unpriced: [] },
        ],
        live: { equity: "1800.00", unpriced: [], at: Date.now() },
      }),
    );
    await conn(page, "binance").getByRole("button", { name: "P/L calendar of Binance" }).click();
    const dialog = page.locator(".ac-pnl-dialog");
    await expect(dialog.locator("#ac-pnl-title")).toHaveText("Binance · P/L");
    await expect(dialog.locator("[data-tile=now] .pf-tile-value")).toHaveText("1,800.00");
    await expect(dialog.locator("[data-tile=week] .pf-tile-value")).toHaveText("0.00");
    await expect(dialog.locator('.pf-cal-cell[aria-current="date"] .pf-cal-value')).toHaveText(
      "+23.31",
    );
    await expect(dialog.locator(`.pf-cal-cell[data-day="${day(1)}"]`)).toHaveAttribute(
      "data-dir",
      "up",
    );
    await expect(dialog).toContainText("Deposits and withdrawals count too.");
    await expect(dialog).toContainText("Not counted (no reference price): ZZZ");
    await expect(dialog.locator(".pf-cal-sum")).toHaveCount(4);
    await expect(dialog.getByRole("button", { name: /^(buy|sell|send)/i })).toHaveCount(0);
    const axe = await new AxeBuilder({ page })
      .include(".ac-pnl-dialog")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
  });
}

test("a venue with a token or a report has its own words and refuses the wrong shape", async ({
  page,
}) => {
  await signedIn(page);
  await section(page).locator(".ac-add").click();
  await section(page).locator('.ac-venue-card[data-venue="oanda"]').click();
  await expect(section(page).locator("#ac-venue-title")).toHaveText(
    "OANDA · connect with an access token",
  );
  await expect(section(page).locator(".ac-refuse")).toContainText("no read-only token");
  await section(page).locator('.ac-venue-card[data-venue="ibkr"]').click();
  await expect(section(page).locator('label[for="ac-apiKey"]')).toHaveText("Flex Query number");
  await expect(section(page).locator(".ac-refuse")).toContainText("never trade or withdraw");
  await fillKey(page);
  await section(page).locator(".ac-test").click();
  await expect(result(page)).toHaveAttribute("data-tone", "problem");
  await section(page).locator('.ac-venue-card[data-venue="ctrader"]').click();
  await expect(section(page).locator(".ac-venue-body .ac-badge")).toHaveText("Not available yet");
});

test("AI on my machine: shown to license owners, says what happens when the machine is off", async ({
  page,
}) => {
  const license = {
    licensed: true,
    plan: "personal",
    expiresAt: 1_830_000_000_000,
    machines: [{ id: "node_1", name: "Mac Studio", class: "B", online: false }],
  };
  let on = false;
  const puts: unknown[] = [];
  await signedIn(page);
  const way = section(page).locator(".ac-node");
  await expect(way).toHaveCount(0); // this server has no license and no trial
  await page.route("**/api/account/own-ai", (r) => {
    if (r.request().method() === "PUT") {
      puts.push(r.request().postDataJSON());
      on = (r.request().postDataJSON() as { on: boolean }).on;
    }
    return json(r, { on, ...license });
  });
  await page.route("**/api/account/local/early", (r) => json(r, { state: "none", endsAt: 1 }));
  await page.route("**/api/account/local/nodes", (r) => json(r, []));
  await page.route("**/api/account/local/points", (r) => json(r, NO_POINTS));
  await page.reload();
  await expect(way).toContainText("Off. The assistant uses TradeGlot's AI.");
  await way.getByRole("link", { name: "Open" }).click();
  const box = page.locator(".node-host .ac-own-ai");
  await box.getByRole("switch", { name: "Run AI on my machine" }).check();
  await expect(box).toContainText("your machine is not connected, so the assistant cannot answer");
  await box.getByRole("switch").uncheck();
  await expect(box).toContainText("Off. The assistant uses TradeGlot's AI.");
  expect(puts).toEqual([{ on: true }, { on: false }]);
  const axe = await new AxeBuilder({ page }).include(".ac-own-ai").analyze();
  expect(axe.violations).toEqual([]);
});
