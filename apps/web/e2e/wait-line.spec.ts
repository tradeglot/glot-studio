// While an AI answer forms the person sees that it runs, for how long and how long it usually
// takes; a slow answer says so, and a failure shows as an error instead.
import { expect, test, type Page, type Route } from "@playwright/test";

const FREE = "**/api/ai/free";
const answer = {
  choices: [{ message: { content: "It buys on a cross." }, finish_reason: "stop" }],
};

async function askSlow(page: Page): Promise<Route> {
  await page.route("**/api/ai/free/quota", (r) => r.fulfill({ json: { quota: null } }));
  let held!: (r: Route) => void;
  const request = new Promise<Route>((ok) => (held = ok));
  await page.route(FREE, (r) => held(r));
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await drawer.locator("select.ai-provider").selectOption("free");
  await drawer.locator(".ai-input").fill("what does this do?");
  await drawer.locator("[data-action=ai-send]").click();
  return request;
}

test("the code assistant shows it is working, a clock and the usual time", async ({ page }) => {
  const route = await askSlow(page);
  const wait = page.locator(".ai-drawer .wait-line");
  await expect(wait.locator(".wait-label")).toHaveText(/Thinking|suy nghĩ/);
  await expect(wait.locator(".wait-detail")).toHaveText(/under 3 minutes|dưới 3 phút/);
  await expect(wait.locator(".wait-clock")).toHaveText(/0:0[1-9]/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/code.png` });

  await page.locator("[data-action=ai-minimize]").click();
  await expect(page.locator("[data-action=ai-restore]")).toHaveAttribute("aria-busy", "true");
  await page.locator("[data-action=ai-restore]").click();

  await route.fulfill({ json: answer });
  await expect(page.locator(".ai-drawer .ai-assistant")).toContainText("It buys on a cross.");
  await expect(wait).toHaveCount(0);
  await expect(page.locator("[data-action=ai-restore]")).not.toHaveAttribute("aria-busy", "true");
});

test("a slow answer says so, and a failure shows as an error", async ({ page }) => {
  await page.clock.install();
  const route = await askSlow(page);
  await page.clock.fastForward("04:00");
  const wait = page.locator(".ai-drawer .wait-line");
  await expect(wait.locator(".wait-detail")).toHaveText(/longer than usual|Lâu hơn thường lệ/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/late.png` });
  await route.fulfill({ status: 502, json: { error: { message: "model offline" } } });
  await expect(page.locator(".ai-drawer .ai-error")).toContainText("model offline");
  await expect(wait).toHaveCount(0);
});

test("Stop ends the wait", async ({ page }) => {
  await askSlow(page);
  await page.locator("[data-action=ai-send]").click();
  await expect(page.locator(".ai-drawer .ai-error")).toHaveText(/Stopped|Đã dừng/);
  await expect(page.locator(".ai-drawer .wait-line")).toHaveCount(0);
});

/** Trader chat, signed in; the test answers each held chat request itself. */
async function askChat(page: Page): Promise<Route> {
  await page.addInitScript(() => {
    localStorage.setItem("glot-studio.role", "trader");
    localStorage.setItem("glot.trader.morning", new Date().toDateString());
  });
  const user = { id: "u1", email: "ada@example.com", displayName: "Ada", avatarUrl: null };
  await page.route("**/api/me", (r) =>
    r.fulfill({ json: { user, providers: ["github"], signInOrigin: "https://id.example.test" } }),
  );
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/account/lexicon", (r) => r.fulfill({ json: { words: [], max: 500 } }));
  await page.route("**/api/account/hub/assistant_parse", (r) =>
    r.fulfill({ status: 503, json: { error: "hub_off" } }),
  );
  let held!: (r: Route) => void;
  const request = new Promise<Route>((ok) => (held = ok));
  await page.route(/\/api\/account\/hub\/assistant_chat/, (r) => held(r));
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock#trade/assistant`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chat-note")).toContainText(/chat mode|trò chuyện/);
  await page.locator(".chat-input").fill("why does inflation matter for markets?");
  await page.locator(".chat-send").click();
  return request;
}

test("the trader assistant shows the wait, then a failure in plain words", async ({ page }) => {
  const route = await askChat(page);
  const wait = page.locator(".chat-log .wait-line");
  await expect(wait.locator(".wait-detail")).toHaveText(/5 to 20 seconds|5 đến 20 giây/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat.png` });
  await route.fulfill({ status: 502, json: { error: "hub_failed" } });
  await expect(page.locator(".chat-text").last()).toHaveText(/could not answer|chưa trả lời được/);
  await expect(wait).toHaveCount(0);
});

test("a model that only thinks is asked again, then the drawer says it gave no answer", async ({
  page,
}) => {
  const route = await askSlow(page);
  const thinking = { finish_reason: "length", message: { content: null, reasoning: "hmm" } };
  let second = 0;
  await page.unroute(FREE);
  await page.route(FREE, (r) => {
    second++;
    return r.fulfill({ json: { choices: [thinking] } });
  });
  await route.fulfill({ json: { choices: [thinking] } });
  await expect(page.locator(".ai-drawer .ai-error")).toContainText(/cut off|bị cắt/);
  expect(second).toBe(1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cut.png` });
});
