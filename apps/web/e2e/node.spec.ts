// The Node workspace: offered beside Trader and Developer, on phones as the last tab. TradeGlot ID is mocked;
// no machine is touched.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

const home = `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`;
const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });
const DAY = 86_400_000;

const POINTS = {
  points: 0,
  held: 334,
  week: { hours: 31, jobs: 59, tokens: 90_000, points: 334 },
  recent: [{ at: Date.UTC(2026, 11, 25), kind: "job", count: 12, points: 90 }],
  waiting: [{ name: "Studio Mac", held: 334, days: 3, jobs: 59, percent: 98 }],
  rule: { days: 7, jobs: 20, percent: 90 },
};
const NETWORK = {
  machines: { total: 214, online: 168 },
  work: { done: 8420, percent: 99 },
  weeks: Array.from({ length: 12 }, (_, i) => ({
    start: Date.UTC(2026, 9, 5) + i * 7 * DAY,
    machines: 12 + i * 18,
  })),
  places: [
    { country: "VN", machines: 78 },
    { country: "TH", machines: 14 },
  ],
  elsewhere: 122,
  few: 5,
};

const PHRASES = {
  open: false,
  consent: "",
  points: { sentence: 20, rating: 1 },
  mine: [{ id: "p1", lang: "th", text: "ซื้อทองคำ", state: "waiting" }],
  languages: [
    { code: "vi", sentences: 420, approved: 380, supported: true, ready: false },
    { code: "th", sentences: 312, approved: 305, supported: false, ready: true },
  ],
};
const OPEN = { ...PHRASES, open: true, consent: "2027-01-draft" };

interface Mock {
  state: "none" | "active";
  machines: Record<string, unknown>[];
  puts: unknown[];
  phrases: Record<string, unknown>;
}

function machine(over: Record<string, unknown> = {}) {
  return {
    id: "node_1",
    name: "Studio Mac",
    class: "B",
    machine: { chatTps: 50 },
    online: true,
    lastSeenAt: Date.now(),
    setup: { step: "ready", done: null, total: null },
    share: {
      on: false,
      open: false,
      idleOnly: true,
      away: null,
      hours: null,
      pausedUntil: null,
      improve: false,
      improveOpen: false,
      review: { state: "approved", reason: null, askAgainAt: null },
    },
    ...over,
  };
}

async function mock(page: Page, start: Partial<Mock> = {}): Promise<Mock> {
  const m: Mock = { state: "active", machines: [machine()], puts: [], phrases: PHRASES, ...start };
  await page.route("**/api/me", (r) =>
    json(r, {
      user: {
        id: "u1",
        email: "ada@example.com",
        displayName: "Ada",
        avatarUrl: null,
        tier: "free",
      },
      providers: ["github"],
    }),
  );
  await page.route("**/api/account/**", (r) => {
    const path = new URL(r.request().url()).pathname.replace(/^.*\/account\//, "");
    const method = r.request().method();
    if (path === "local/early")
      return json(r, { state: m.state, endsAt: Date.UTC(2027, 1, 28, 17) });
    if (path === "local/early/join") {
      m.state = "active";
      return json(r, {});
    }
    if (path === "local/nodes") return json(r, m.machines);
    if (path === "local/points") return json(r, POINTS);
    if (path === "local/network") return json(r, NETWORK);
    if (path === "local/pairing-codes")
      return json(r, { code: "AB12-CD34", expiresAt: Date.now() + 1_800_000 });
    if (path === "local/phrases" && method === "POST") {
      m.puts.push(r.request().postDataJSON());
      return json(r, { supported: false });
    }
    if (path === "local/phrases") return json(r, m.phrases);
    if (path.startsWith("local/phrases/to-rate/"))
      return json(r, m.puts.length > 1 ? [] : [{ id: "p2", text: "Mua vàng đi" }]);
    if (path === "local/phrases/p2/rating" || path === "local/nodes/node_1/review") {
      m.puts.push(path);
      return json(r, {});
    }
    if (path === "own-ai")
      return json(r, { on: false, licensed: m.state === "active", machines: m.machines });
    if (method === "PUT" && path === "local/nodes/node_1/share") {
      m.puts.push(r.request().postDataJSON());
      const now = m.machines[0]!.share as Record<string, unknown>;
      m.machines = [machine({ share: { ...now, on: true, open: true, away: true } })];
      return json(r, m.machines[0]!.share);
    }
    return json(r, {}, 404);
  });
  return m;
}

async function open(page: Page, hash = "#node"): Promise<void> {
  await page.goto(home + hash);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}
const body = (page: Page) => page.locator(".node-main");
const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined;

test("the switch offers it, its address opens it, and other roles take the screen back", async ({
  page,
}) => {
  await mock(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page, "");
  await expect(page.locator(".role-option")).toHaveCount(3);
  await page.evaluate(() => (location.hash = "#node/network"));
  await expect(page.locator("body")).toHaveAttribute("data-role", "node");
  await expect(page.locator(".role-option")).toHaveCount(3);
  await expect(page.locator("[data-node=network]")).toHaveAttribute("aria-current", "page");
  await expect(body(page)).toContainText("of 214 that share");

  await page.locator(".role-option[data-role=developer]").click();
  await expect(page.locator(".node-host")).toBeHidden();
  await expect(page.locator(".editor-area")).toBeVisible();
  expect(page.url()).not.toContain("#node");
  await page.reload();
  await expect(page.locator(".role-option")).toHaveCount(3);
  await page.locator(".role-option[data-role=node]").click();
  await expect(body(page)).toContainText("Studio Mac");
  await expect(page).toHaveURL(/#node$/);
});

test("a person joins with a code, adds a machine, uses it and shares it", async ({ page }) => {
  const m = await mock(page, { state: "none", machines: [] });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  await page.getByLabel("Invitation code").fill("ab12-cd34");
  await page.getByRole("button", { name: "Start the trial" }).click();
  await expect(body(page)).toContainText("Free trial until");
  await page.getByRole("button", { name: "Add a machine" }).click();
  await page.getByLabel("Windows", { exact: true }).check();
  await expect(page.getByText("Windows is not open yet")).toBeVisible();
  await expect(page.locator("#mach-line")).toHaveCount(0);
  await page.getByLabel("Mac, Linux", { exact: true }).check();
  await expect(page.getByLabel("Install line")).toHaveValue(
    /install\.sh \| sh -s -- --code AB12-CD34$/,
  );
  await shot(page, "add");
  m.machines = [machine({ setup: { step: "download", done: 5e9, total: 24e9 } })];
  await expect(body(page)).toContainText("5.0 of 24.0 GB", { timeout: 10_000 });
  m.machines = [machine()];
  await expect(page.getByRole("button", { name: "Use the AI on this machine" })).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Back to my machines" }).click();
  await page.getByRole("switch", { name: /Share while it is free/ }).check();
  await expect(body(page)).toContainText("Free now. The network may use it");
  expect(m.puts).toEqual([{ on: true }]);
});

test("a refused machine shows why, and its owner can ask for another look", async ({ page }) => {
  const m = await mock(page);
  const refused = (askAgainAt: number) => [
    machine({
      share: {
        ...machine().share,
        on: true,
        review: { state: "stopped", reason: "wrong_answers", askAgainAt },
      },
    }),
  ];
  m.machines = refused(Date.now() + 5 * DAY);
  await open(page);
  await expect(body(page)).toContainText("answered too many test questions wrong");
  await expect(body(page)).toContainText("You can ask for another look from");
  await shot(page, "stopped");
  m.machines = refused(Date.now() - DAY);
  await page.reload();
  await page.getByRole("button", { name: "Ask for another look" }).click();
  await expect.poll(() => m.puts).toEqual(["local/nodes/node_1/review"]);
});

test("sentences: hidden while closed, then any language can be given and checked", async ({
  page,
}) => {
  const m = await mock(page);
  await open(page);
  await expect(body(page)).toContainText("Studio Mac");
  await expect(page.locator("[data-node=contribute]")).toBeHidden();
  m.phrases = OPEN;
  await page.reload();
  await page.locator("[data-node=contribute]").click();
  await page.getByLabel("Language", { exact: true }).fill("Thai");
  await page.getByLabel("How would you say it?").fill("ขายทองคำ");
  await page.getByRole("button", { name: "Send the sentence" }).click();
  await expect(body(page)).toContainText("Tick the box");
  await page.getByLabel(/may keep this sentence/).check();
  await page.getByRole("button", { name: "Send the sentence" }).click();
  await expect(body(page)).toContainText("Glot does not speak this language yet");
  expect(m.puts).toEqual([
    { lang: "th", text: "ขายทองคำ", meant: "", open: false, consent: "2027-01-draft" },
  ]);
  await page.getByRole("button", { name: "Show sentences" }).click();
  await page.getByRole("button", { name: "Sounds right" }).click();
  await expect(body(page)).toContainText("No sentence to check");
});

for (const section of ["", "/network", "/points", "/contribute"])
  for (const width of [1440, 390])
    test(`section "${section}" fits ${width} px and passes the accessibility checks`, async ({
      page,
    }) => {
      const m = await mock(page, { phrases: OPEN });
      m.machines = [machine({ share: { ...machine().share, on: true, open: true, away: true } })];
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await open(page, `#node${section}`);
      await expect(body(page).locator(".pf-card").first()).toBeVisible();
      await shot(page, `${section.slice(1) || "machines"}-${width}`);
      const over = await body(page).evaluate((e) =>
        [e, ...e.querySelectorAll(".pf-card-body")]
          .filter((x) => x.scrollWidth > x.clientWidth + 1)
          .map((x) => x.className),
      );
      expect(over).toEqual([]);
      const axe = await new AxeBuilder({ page }).include(".node-host").analyze();
      expect(axe.violations).toEqual([]);
    });

test("a person without an invitation finds it on a phone and learns where the code goes", async ({
  page,
}) => {
  await mock(page, { state: "none", machines: [] });
  await page.route("**/api/account/own-ai", (r) => json(r, { on: false, licensed: false }));
  await page.route("**/api/account/local/network", (r) => json(r, { error: "not_open" }, 404));
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "");
  await shot(page, "phone-tab");
  await page.locator(".phone-tabs").getByRole("link", { name: "Node" }).click();
  await expect(page.getByLabel("Invitation code")).toBeVisible();
  await page.locator("[data-node=network]").click();
  await expect(body(page)).toContainText("after you join the trial");
  await expect(page.locator(".node-rules a")).toHaveAttribute(
    "href",
    "https://tradeglot.com/local/rules/",
  );
  await shot(page, "not-joined");
  await body(page).getByRole("link", { name: "Enter the code" }).click();
  await expect(page.getByLabel("Invitation code")).toBeVisible();
  await page.getByRole("button", { name: "Back to the Studio" }).click();
  await expect(page.locator(".ac-node")).toContainText("open by invitation");
  await page.reload();
  await expect(page.locator(".phone-tabs").getByRole("link", { name: "Node" })).toBeVisible();
});

test("on a phone there is a way back to the Studio", async ({ page }) => {
  await mock(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByRole("button", { name: "Back to the Studio" }).click();
  await expect(page.locator(".node-host")).toBeHidden();
  await expect(page.locator(".trader-section.ac-section")).toBeVisible();
  await page.locator(".ac-node").getByRole("link", { name: "Open" }).click();
  await expect(body(page)).toContainText("Studio Mac");
});

test("signed out, and on a Studio without the network, it says so", async ({ page }) => {
  let status = 401;
  await page.route("**/api/account/**", (r) => json(r, { error: "x" }, status));
  await page.route("**/api/me", (r) => json(r, { user: null, providers: ["github"] }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(body(page)).toContainText("Sign in to see your machines");
  status = 404;
  await page.reload();
  await expect(body(page)).toContainText("not open on this Studio yet");
  await page.goto("about:blank");
  await open(page, "");
  await expect(page.locator(".role-option[data-role=node]")).toHaveCount(0);
});
