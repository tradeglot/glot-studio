// Price alerts mirrored in TradeGlot ID when signed in, and the phone and browser notifications
// switch (service worker registration, PushManager and notification permission faked: headless
// browsers have no push service). TradeGlot ID is mocked (`auto-helpers.ts`); no live host is asked.
import { expect, test, type Page } from "@playwright/test";
import { alertsPane, fixClock, setBelowAlert } from "./alert-helpers";
import { mockId, type Calls, type Opts } from "./auto-helpers";
import { home, MARKET } from "./paper-helpers";

/** Fakes the service worker registration, PushManager and notification permission. */
async function fakePush(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const sub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/e2e",
      toJSON: () => ({ endpoint: sub.endpoint, keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => ((current = null), true),
    };
    let current: typeof sub | null = null;
    let registered = false;
    const reg = {
      pushManager: {
        getSubscription: async () => current,
        subscribe: async (o: { applicationServerKey?: Uint8Array }) => {
          w.__keyBytes = o.applicationServerKey?.length ?? 0;
          current = sub;
          return sub;
        },
      },
    };
    const sw = navigator.serviceWorker;
    Object.defineProperty(sw, "register", { value: async () => ((registered = true), reg) });
    Object.defineProperty(sw, "getRegistration", {
      value: async () => (registered ? reg : undefined),
    });
    Object.defineProperty(sw, "ready", { get: () => Promise.resolve(reg) });
    if (!("PushManager" in window)) w.PushManager = function PushManager() {};
    let perm = "default";
    Object.defineProperty(Notification, "permission", { get: () => perm, configurable: true });
    Notification.requestPermission = async () => ((perm = "granted"), "granted");
  });
}

async function openAlertsSignedIn(page: Page, o: Opts = {}): Promise<Calls> {
  const calls = await mockId(page, o);
  await fakePush(page);
  await fixClock(page);
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".chart-data").selectOption(MARKET, { force: true });
  await page.keyboard.press("ControlOrMeta+k");
  await page.locator("dialog[open] input").fill("alert");
  await page.locator('dialog[open] [data-action="alert"]').first().click();
  await expect(alertsPane(page)).toBeVisible();
  return calls;
}

test("the push switch subscribes this browser and unsubscribes it", async ({ page }) => {
  const calls = await openAlertsSignedIn(page);
  const sw = alertsPane(page).locator(".push-switch-btn");
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => (window as unknown as { __keyBytes: number }).__keyBytes)).toBe(
    65,
  );
  expect(calls.posts.find((c) => c.path === "push")?.body).toEqual({
    endpoint: "https://fcm.googleapis.com/fcm/send/e2e",
    keys: { p256dh: "p", auth: "a" },
  });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  expect(calls.deletes.find((c) => c.path === "push")?.body).toEqual({
    endpoint: "https://fcm.googleapis.com/fcm/send/e2e",
  });
});

test("without push keys the switch says notifications are not on yet", async ({ page }) => {
  await openAlertsSignedIn(page, { pushKey: false });
  await alertsPane(page).locator(".push-switch-btn").click();
  await expect(alertsPane(page).locator(".push-switch-note")).toHaveText(
    "Notifications are not switched on yet.",
  );
  await expect(alertsPane(page).locator(".push-switch-btn")).toHaveAttribute(
    "aria-checked",
    "false",
  );
});

test("signed-in alerts are created and removed in TradeGlot ID", async ({ page }) => {
  const calls = await openAlertsSignedIn(page);
  const level = await setBelowAlert(page, false);
  await expect.poll(() => calls.posts.filter((c) => c.path === "account/alerts").length).toBe(1);
  expect(calls.posts.find((c) => c.path === "account/alerts")?.body).toEqual({
    symbol: "BTCUSDT",
    op: "below",
    price: Number(level).toFixed(2),
  });
  await alertsPane(page).locator(".alerts-remove").first().click();
  await expect.poll(() => calls.deletes.map((c) => c.path)).toContain("account/alerts/srv_1");
});
