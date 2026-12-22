// Glot Studio service worker: notifications only (TradeGlot ID K6, K10). TradeGlot ID sends an
// empty push when a server alert fires, an A2 proposal waits for approval or the runner pauses a
// session. This worker asks the Studio's `/api/account/inbox-hint` (same origin, session cookie)
// for the counts and shows one notification that sums them up; when only price alerts fired it
// reads `/api/account/alerts/fired?since=` and shows one notification per alert. A click opens the
// Studio at Automation (proposals, paused sessions) or the Inbox. It caches nothing and never
// touches an order. Registered by `src/trader/push.ts`. The page's i18n module is not loaded
// here, so the few strings sit in `TEXT`, picked by the browser language.
const STATE = "glot-push-state";
const SINCE = "/__glot-push-since";

async function readSince() {
  try {
    const r = await (await caches.open(STATE)).match(SINCE);
    const n = r ? Number(await r.text()) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

async function writeSince(n) {
  try {
    await (await caches.open(STATE)).put(SINCE, new Response(String(n)));
  } catch {
    // no cache storage: the 24 h window of the server still applies
  }
}

function group(price) {
  const [i, f] = String(price).split(".");
  const body = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return f ? `${body}.${f}` : body;
}

async function showFired() {
  const since = await readSince();
  let alerts = [];
  let now = Date.now();
  try {
    const r = await fetch(`/api/account/alerts/fired?since=${since}`, {
      credentials: "same-origin",
    });
    if (r.ok) {
      const body = await r.json();
      alerts = Array.isArray(body.alerts) ? body.alerts : [];
      if (typeof body.now === "number") now = body.now;
    }
  } catch {
    // offline: the generic notification below
  }
  if (!alerts.length) {
    return self.registration.showNotification("TradeGlot price alert", {
      body: "A price alert fired. Open Glot Studio to see it.",
      tag: "glot-alert",
      data: { url: "/#trade/assistant/alerts" },
    });
  }
  await writeSince(Math.max(now, ...alerts.map((a) => Number(a.firedAt) || 0)));
  await Promise.all(
    alerts.map((a) =>
      self.registration.showNotification(`${a.name} ${a.op} ${group(a.price)}`, {
        body: `Price ${group(a.firedPrice ?? a.price)}${a.note ? ` · ${a.note}` : ""}. Alerts only notify; nothing was traded.`,
        tag: `glot-alert-${a.id}`,
        data: { url: "/#trade/assistant/alerts" },
      }),
    ),
  );
}

const TEXT = {
  en: {
    title: "Glot Studio",
    proposals: (n) =>
      n === 1 ? "1 order waiting for your approval" : `${n} orders waiting for your approval`,
    paused: (n) => (n === 1 ? "A session paused" : `${n} sessions paused`),
    alerts: (n) => (n === 1 ? "Price alert fired" : `${n} price alerts fired`),
    paper: "Paper account.",
    generic: "Something needs your attention. Open Glot Studio to see it.",
  },
  vi: {
    title: "Glot Studio",
    proposals: (n) => `${n} lệnh đang chờ bạn duyệt`,
    paused: (n) => (n === 1 ? "Một phiên đã tạm dừng" : `${n} phiên đã tạm dừng`),
    alerts: (n) => (n === 1 ? "Cảnh báo giá đã kích hoạt" : `${n} cảnh báo giá đã kích hoạt`),
    paper: "Tài khoản giấy.",
    generic: "Có việc cần bạn xem. Mở Glot Studio để xem.",
  },
};
const AUTO_URL = "/#trade/auto";
const INBOX_URL = "/#trade/assistant/inbox";

const text = () =>
  TEXT[
    String(self.navigator?.language ?? "en")
      .toLowerCase()
      .startsWith("vi")
      ? "vi"
      : "en"
  ];
const count = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** The notification for inbox-hint counts: `{ title, body, url }`, or null when nothing is counted. */
function summary(hint, tx) {
  const p = count(hint?.pendingProposals);
  const s = count(hint?.pausedSessions);
  const a = count(hint?.firedAlerts);
  const lines = [p && tx.proposals(p), s && tx.paused(s), a && tx.alerts(a)].filter(Boolean);
  if (!lines.length) return null;
  return {
    title: tx.title,
    body: `${lines.join(" · ")}. ${p || s ? tx.paper : ""}`.trim(),
    url: p || s ? AUTO_URL : INBOX_URL,
  };
}

async function readHint() {
  try {
    const r = await fetch("/api/account/inbox-hint", { credentials: "include" });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

async function onPush() {
  const tx = text();
  const hint = await readHint();
  const p = count(hint?.pendingProposals);
  const s = count(hint?.pausedSessions);
  if (hint && !p && !s && count(hint.firedAlerts)) return showFired();
  const n = summary(hint, tx);
  return self.registration.showNotification(n ? n.title : tx.title, {
    body: n ? n.body : tx.generic,
    tag: "glot-inbox",
    data: { url: n ? n.url : INBOX_URL },
  });
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => e.waitUntil(onPush()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || INBOX_URL;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) return open.focus().then(() => open.navigate(url).catch(() => undefined));
      return self.clients.openWindow(url);
    }),
  );
});
