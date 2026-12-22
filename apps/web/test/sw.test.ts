// The service worker (`public/sw.js`) run with a fake `self`: after an empty push it reads
// `/api/account/inbox-hint` and words one notification, falls back to a generic one when the read
// fails, keeps one notification per alert when only price alerts fired, and a click opens the
// Studio at Automation or the Inbox. Counts are made up.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SRC = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

interface Shown {
  title: string;
  body: string;
  tag: string;
  data: { url: string };
}

type Answer = Record<string, unknown> | "fail" | number;

function load(answers: Record<string, Answer>, language = "en-US") {
  const listeners: Record<string, (e: unknown) => void> = {};
  const shown: Shown[] = [];
  const asked: { url: string; credentials?: string }[] = [];
  const opened: string[] = [];
  const self = {
    navigator: { language },
    location: { origin: "https://studio.test" },
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
    skipWaiting: () => undefined,
    registration: {
      showNotification: async (title: string, o: Omit<Shown, "title">) =>
        void shown.push({ title, ...o }),
    },
    clients: {
      claim: async () => undefined,
      matchAll: async () => [],
      openWindow: async (url: string) => void opened.push(url),
    },
  };
  const fetch = async (url: string, init: { credentials?: string } = {}) => {
    asked.push({ url, credentials: init.credentials });
    const key = Object.keys(answers).find((k) => url.startsWith(k));
    const a = key ? answers[key]! : 404;
    if (a === "fail") throw new TypeError("offline");
    const status = typeof a === "number" ? a : 200;
    return { ok: status < 300, status, json: async () => a };
  };
  const caches = { open: async () => ({ match: async () => undefined, put: async () => {} }) };
  new Function("self", "fetch", "caches", SRC)(self, fetch, caches);
  const fire = async (type: string, e: Record<string, unknown> = {}) => {
    let done: unknown;
    listeners[type]!({ ...e, waitUntil: (p: unknown) => (done = p) });
    await done;
  };
  return { shown, asked, opened, fire };
}

const HINT = "/api/account/inbox-hint";

describe("service worker push", () => {
  it("sums up proposals, paused sessions and alerts in one notification to Automation", async () => {
    const sw = load({ [HINT]: { pendingProposals: 2, pausedSessions: 1, firedAlerts: 1 } });
    await sw.fire("push");
    expect(sw.asked[0]).toEqual({ url: HINT, credentials: "include" });
    expect(sw.shown).toHaveLength(1);
    expect(sw.shown[0]!.body).toBe(
      "2 orders waiting for your approval · A session paused · Price alert fired. Paper account.",
    );
    expect(sw.shown[0]!.data.url).toBe("/#trade/auto");
  });

  it("speaks Vietnamese when the browser does", async () => {
    const sw = load(
      { [HINT]: { pendingProposals: 1, pausedSessions: 0, firedAlerts: 0 } },
      "vi-VN",
    );
    await sw.fire("push");
    expect(sw.shown[0]!.body).toBe("1 lệnh đang chờ bạn duyệt. Tài khoản giấy.");
  });

  it("falls back to a generic notification to the Inbox when the hint cannot be read", async () => {
    for (const answer of ["fail", 401] as const) {
      const sw = load({ [HINT]: answer });
      await sw.fire("push");
      expect(sw.shown).toHaveLength(1);
      expect(sw.shown[0]!.body).toBe("Something needs your attention. Open Glot Studio to see it.");
      expect(sw.shown[0]!.data.url).toBe("/#trade/assistant/inbox");
    }
  });

  it("keeps one notification per fired alert when only alerts fired", async () => {
    const sw = load({
      [HINT]: { pendingProposals: 0, pausedSessions: 0, firedAlerts: 1 },
      "/api/account/alerts/fired": {
        now: 5,
        alerts: [{ id: "a1", name: "XAUUSD", op: "≥", price: "4116.4", firedAt: 4 }],
      },
    });
    await sw.fire("push");
    expect(sw.shown).toHaveLength(1);
    expect(sw.shown[0]!.title).toBe("XAUUSD ≥ 4,116.4");
  });

  it("opens the Studio at the notification's address on click", async () => {
    const sw = load({});
    let closed = false;
    await sw.fire("notificationclick", {
      notification: { data: { url: "/#trade/auto" }, close: () => (closed = true) },
    });
    expect(closed).toBe(true);
    expect(sw.opened).toEqual(["/#trade/auto"]);
  });
});
