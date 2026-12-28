// The background worker: opens the side panel, keeps the alert list, checks it on a timer (also
// with every trading tab closed, while Chrome runs) and shows notifications.
import type { Alert } from "./alerts";
import { checkAlerts, type Fired } from "./check-alerts";
import { backgroundEngine } from "./engine";
import { num, priceDigits } from "./format";
import { makeT, pickLang } from "./i18n";
import { Runner } from "./indicators";
import { STUDIO, adapterFor, loadCatalog, studioLink } from "./market";
import type { Request, TabGranted } from "./messages";
import { startSignals } from "./signal-worker";
import { load, save } from "./storage";

const TIMER = "check-alerts";
/** The shortest period Chrome allows. */
const EVERY_MINUTES = 0.5;

// Opened from the click itself: only then does Chrome let Lens see this tab's address (activeTab).
chrome.action.onClicked.addListener((tab) => {
  void chrome.sidePanel.open({ windowId: tab.windowId });
  const granted: TabGranted = { type: "tab/granted" };
  chrome.runtime.sendMessage(granted).catch(() => undefined); // no panel is open yet
});

let runner: Promise<Runner> | null = null;
function startRunner(): Promise<Runner> {
  runner ??= backgroundEngine().then((e) => Runner.open(e));
  runner.catch(() => (runner = null));
  return runner;
}

// Every change to the alert list waits for the one before it.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
}

async function setAlerts(alerts: Alert[]): Promise<void> {
  await save({ alerts });
  await setTimer(alerts);
}

async function setTimer(alerts: readonly Alert[]): Promise<void> {
  if (!alerts.some((a) => a.on)) await chrome.alarms.clear(TIMER);
  else if (!(await chrome.alarms.get(TIMER)))
    await chrome.alarms.create(TIMER, { periodInMinutes: EVERY_MINUTES });
}

async function change(r: Request): Promise<void> {
  const { alerts } = await load();
  if (r.type === "alert/add") await setAlerts([r.alert, ...alerts]);
  else if (r.type === "alert/remove") await setAlerts(alerts.filter((a) => a.id !== r.id));
  else await setAlerts(alerts.map((a) => (a.id === r.id ? switched(a, r) : a)));
}

function switched(a: Alert, r: Extract<Request, { type: "alert/switch" }>): Alert {
  const next = { ...a, on: r.on, since: Date.now(), problem: null };
  if (next.kind === "signal") return { ...next, lastBar: null };
  return { ...next, side: r.side ?? next.side };
}

async function check(): Promise<void> {
  const { alerts } = await load();
  const result = await checkAlerts(alerts, {
    now: () => Date.now(),
    adapter: adapterFor,
    run: async (...args) => (await startRunner()).run(...args),
  });
  await setAlerts(result.alerts);
  for (const f of result.fired) await notify(f);
}

async function notify({ alert, bar }: Fired): Promise<void> {
  const { lang } = await load();
  const t = makeT(pickLang(lang, navigator.languages));
  const close = Number(bar.close);
  const label = alert.market.label;
  const message =
    alert.kind === "price"
      ? t("notify.price", { level: num(alert.level, priceDigits(alert.level)) })
      : t("notify.signal", { title: alert.title, signal: alert.signal, tf: alert.timeframe });
  await chrome.notifications.create(`${alert.id}|${bar.time}`, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/128.png"),
    title: `${label} ${num(close, priceDigits(close))}`,
    message,
    contextMessage: t("notify.context"),
  });
}

chrome.runtime.onMessage.addListener((r: Request | TabGranted, _sender, reply) => {
  if (!r.type.startsWith("alert/")) return false;
  void inTurn(() => change(r as Request)).then(
    () => reply({ ok: true }),
    (e) => reply({ ok: false, error: String(e) }),
  );
  return true;
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === TIMER) void inTurn(check);
});

chrome.notifications.onClicked.addListener((id) => {
  if (id.startsWith("partner-signal|")) return; // signal-worker.ts opens these
  void (async () => {
    await chrome.notifications.clear(id);
    const alert = (await load()).alerts.find((a) => id.startsWith(`${a.id}|`));
    const tf = alert?.kind === "signal" ? alert.timeframe : "M15";
    const link = alert && studioLink(alert.market, tf, await loadCatalog());
    await chrome.tabs.create({ url: link ?? STUDIO });
  })();
});

startSignals();

// Chrome may drop timers on an update or a restart.
const restore = () => void inTurn(async () => setTimer((await load()).alerts));
chrome.runtime.onInstalled.addListener(restore);
chrome.runtime.onStartup.addListener(restore);
