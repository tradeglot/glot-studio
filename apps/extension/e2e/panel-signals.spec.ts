import AxeBuilder from "@axe-core/playwright";
import type { Worker } from "@playwright/test";
import { expect, test } from "./lens";

const TV = "https://www.tradingview.com/chart/abc/?symbol=BINANCE%3ASOLUSDT&interval=5";
const TV_TITLE = "SOLUSDT 100.50 ▲ +1.12% Unnamed";
const signal = (time: number, over = {}) => ({
  id: `A:M5:${time}:BUY`,
  time,
  direction: "BUY",
  price: 100.25,
  score: 75,
  ai: { score: 41 },
  sl: 98,
  tp: [102.5, 104.75],
  reasons: ["Trend agrees"],
  strategy_code: "SC-1",
  closed: true,
  ...over,
});

/** Stands in for Chrome's sign-in window: "allow" comes back with a code, "close" does not. */
const answerSignIn = (worker: Worker, how: "allow" | "close" | "forged") =>
  worker.evaluate((how) => {
    chrome.identity.launchWebAuthFlow = (async ({ url }: { url: string }) => {
      if (how === "close") throw new Error("The user did not approve access.");
      const q = new URL(url).searchParams;
      (globalThis as { asked?: string }).asked = url;
      const state = how === "forged" ? "someone-elses" : q.get("state")!;
      return `${q.get("redirect_uri")}?${new URLSearchParams({ code: "c1", state })}`;
    }) as typeof chrome.identity.launchWebAuthFlow;
  }, how);

const notices = (worker: Worker) => worker.evaluate(() => chrome.notifications.getAll());

test("signs in, shows signals and tells about a new one", async ({ lens }) => {
  const { panel } = await lens.beside(TV, TV_TITLE);
  await expect(panel.locator("output.price")).toHaveText("100.00");
  expect(lens.hub.calls).toEqual([]); // nobody signed in: the hub is never asked
  await panel.getByRole("tab", { name: "Signals" }).click();
  const pane = panel.locator("#pane-signals");
  await expect(pane).toContainText("Acme Signals");
  const signInButton = pane.getByRole("button", { name: "Sign in to TradeGlot" });

  for (const how of ["close", "forged"] as const) {
    await answerSignIn(lens.worker, how);
    await signInButton.click();
    await expect(pane.getByRole("alert")).toContainText("not signed in yet");
  }

  lens.hub.signals = [signal(1_798_420_000), signal(1_798_420_300, { closed: false })];
  await answerSignIn(lens.worker, "allow");
  await signInButton.click();
  const cards = pane.locator("ul.cards").first().locator("> .card");
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("can still disappear");
  await expect(cards.last()).toContainText("Buy 100.25");
  await expect(cards.last()).toContainText("98.00");
  await expect(cards.last()).toContainText("broker server time");
  await cards.last().getByText("Reasons given").click();
  await expect(cards.last()).toContainText("Trend agrees");
  expect((await new AxeBuilder({ page: panel }).analyze()).violations.map((v) => v.id)).toEqual([]);

  // Read-only scope, and every call carries the token.
  const asked = await lens.worker.evaluate(() => (globalThis as { asked?: string }).asked!);
  expect(new URL(asked).searchParams.get("scope")).toBe("market:read");
  expect(lens.hub.calls.every((c) => c.token === "Bearer tgo_1")).toBe(true);

  // Watching starts from the signals that are there: only the next one is news.
  await pane.getByRole("button", { name: /^Notify me/ }).click();
  await expect(pane.getByRole("button", { name: /^Notify me/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect
    .poll(() =>
      lens.worker.evaluate(async () => (await chrome.storage.local.get("watches")).watches),
    )
    .toMatchObject([{ id: "SOLUSDT|M5", newest: 1_798_420_000 }]);
  expect(Object.keys(await notices(lens.worker))).toEqual([]);
  lens.hub.signals = [signal(1_798_420_000), signal(1_798_420_300)];
  await lens.worker.evaluate(() => chrome.alarms.create("check-signals", { delayInMinutes: 0.01 }));
  await expect
    .poll(async () => Object.keys(await notices(lens.worker)), { timeout: 40_000 })
    .toEqual(["partner-signal|SOLUSDT|M5|A:M5:1798420300:BUY"]);
});

test("offers the pairs and timeframes that have signals", async ({ lens }) => {
  await answerSignIn(lens.worker, "allow");
  const { panel } = await lens.beside(TV.replace("SOLUSDT", "ETHUSDT").replace("=5", "=60"), "ETH");
  await panel.getByRole("tab", { name: "Signals" }).click();
  const pane = panel.locator("#pane-signals");
  await pane.getByRole("button", { name: "Sign in to TradeGlot" }).click();
  await expect(pane).toContainText("No signals for ETH/USDT");
  await pane.getByRole("button", { name: "SOL/USDT" }).click();
  await expect(pane).toContainText("No signals on H1");
  await pane.getByRole("button", { name: "M15" }).click();
  await expect(pane).toContainText("No signal on SOL/USDT M15 yet");
});

test("says so when TradeGlot ends the sign-in, and stops watching", async ({ lens }) => {
  await answerSignIn(lens.worker, "allow");
  const { panel } = await lens.beside(TV, TV_TITLE);
  await panel.getByRole("tab", { name: "Signals" }).click();
  const pane = panel.locator("#pane-signals");
  await pane.getByRole("button", { name: "Sign in to TradeGlot" }).click();
  await pane.getByRole("button", { name: /^Notify me/ }).click();
  await expect
    .poll(() => lens.worker.evaluate(() => chrome.alarms.get("check-signals")))
    .toBeTruthy();
  lens.hub.signedIn = false;
  await panel.locator(".tfs [data-tf=M15]").click();
  await expect(pane).toContainText("TradeGlot ended your sign-in");
  expect(Object.keys(await notices(lens.worker))).toEqual(["partner-signal|ended"]);
  expect(await lens.worker.evaluate(() => chrome.alarms.get("check-signals"))).toBeFalsy();
});

test("signing out forgets the sign-in", async ({ lens }) => {
  await answerSignIn(lens.worker, "allow");
  const { panel } = await lens.beside(TV, TV_TITLE);
  await panel.getByRole("tab", { name: "Signals" }).click();
  const pane = panel.locator("#pane-signals");
  await pane.getByRole("button", { name: "Sign in to TradeGlot" }).click();
  await pane.getByRole("button", { name: "Sign out" }).click();
  await expect(pane.getByRole("button", { name: "Sign in to TradeGlot" })).toBeVisible();
  const kept = await lens.worker.evaluate(async () => chrome.storage.local.get("hubTokens"));
  expect(kept).toEqual({});
});
