// The background's half of the Signals tab: signs in and out, reads signals for the panel, and looks
// once a minute for new ones on the pairs the person watches. Kept apart from the alerts, so a slow
// answer here never holds up a price alert.
import { num, priceDigits } from "./format";
import { findPartner, readOffer, readSignals } from "./hub/client";
import { SignedOut, signIn, signOut } from "./hub/sign-in";
import { makeT, pickLang, type T } from "./i18n";
import { STUDIO, loadCatalog, marketFor, studioLink } from "./market";
import type { HubReply, HubRequest } from "./messages";
import { MAX_WATCHES, look, pairOf, type Signal, type Watch } from "./signals";
import { load, save } from "./storage";

const TIMER = "check-signals";
const NOTICE = "partner-signal|";

let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
}

async function setTimer(): Promise<void> {
  const { account, watches } = await load();
  if (account !== "in" || !watches.length) await chrome.alarms.clear(TIMER);
  else if (!(await chrome.alarms.get(TIMER)))
    await chrome.alarms.create(TIMER, { periodInMinutes: 1 });
}

async function words(): Promise<T> {
  return makeT(pickLang((await load()).lang, navigator.languages));
}

function show(id: string, title: string, message: string, context: string): Promise<string> {
  return chrome.notifications.create(id, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/128.png"),
    title,
    message,
    contextMessage: context,
  });
}

/** TradeGlot turned the sign-in down: say so, since watches stop without it. */
async function ended(): Promise<void> {
  const { account, watches } = await load();
  if (account !== "in") return;
  await save({ account: "ended" });
  await setTimer();
  const t = await words();
  if (watches.length)
    await show(`${NOTICE}ended`, t("signals.endedTitle"), t("signals.ended"), "TradeGlot Lens");
}

async function announce(w: Watch, s: Signal, t: T, partner: string): Promise<void> {
  const p = (x: number) => num(x, priceDigits(x));
  const parts = [
    s.stop !== null && `SL ${p(s.stop)}`,
    s.targets.length > 0 && `TP ${p(s.targets[0]!)}`,
    s.score !== null && t("signals.score", { n: s.score }),
  ].filter(Boolean);
  await show(
    `${NOTICE}${w.id}|${s.id}`,
    `${w.label} ${w.timeframe}: ${t(s.side === "BUY" ? "signals.buy" : "signals.sell")} ${p(s.entry)}`,
    parts.join(" · "),
    `${partner} · ${t("notify.context")}`,
  );
}

async function check(): Promise<void> {
  const { account, watches } = await load();
  if (account !== "in" || !watches.length) return setTimer();
  const [t, partner] = await Promise.all([words(), findPartner()]);
  const next: Watch[] = [];
  const news: [Watch, Signal][] = [];
  for (const w of watches) {
    try {
      const r = look(w, await readSignals(w.symbol, w.timeframe), Date.now());
      next.push(r.watch);
      news.push(...r.fresh.map((s): [Watch, Signal] => [w, s]));
    } catch (e) {
      if (e instanceof SignedOut) return ended();
      next.push({ ...w, problem: e instanceof Error ? e.message : String(e) });
    }
  }
  await save({ watches: next });
  for (const [w, s] of news) await announce(w, s, t, partner?.name ?? "TradeGlot");
}

async function answer(r: HubRequest): Promise<unknown> {
  switch (r.type) {
    case "hub/partner":
      return findPartner();
    case "hub/sign-in": {
      const done = await signIn();
      await setTimer();
      return done;
    }
    case "hub/sign-out":
      await signOut();
      return setTimer();
    case "hub/offer":
      return readOffer();
    case "hub/signals":
      return readSignals(r.symbol, r.timeframe);
    case "hub/watch":
      await inTurn(async () => {
        const others = (await load()).watches.filter((w) => w.id !== r.watch.id);
        if (others.length < MAX_WATCHES) await save({ watches: [...others, r.watch] });
        await setTimer();
      });
      return inTurn(check); // notes today's signals now, so the next one is new
    case "hub/unwatch":
      return inTurn(async () => {
        await save({ watches: (await load()).watches.filter((w) => w.id !== r.id) });
        await setTimer();
      });
  }
}

export function startSignals(): void {
  chrome.runtime.onMessage.addListener((r: { type: string }, _sender, reply) => {
    if (!r.type.startsWith("hub/")) return false;
    void answer(r as HubRequest).then(
      (value) => reply({ ok: true, value } satisfies HubReply),
      async (e) => {
        if (e instanceof SignedOut) await ended();
        reply({ ok: false, error: e instanceof Error ? e.message : String(e) } satisfies HubReply);
      },
    );
    return true;
  });
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === TIMER) void inTurn(check);
  });
  chrome.notifications.onClicked.addListener((id) => {
    if (id.startsWith(NOTICE)) void open(id.slice(NOTICE.length));
  });
  const restore = () => void setTimer();
  chrome.runtime.onInstalled.addListener(restore);
  chrome.runtime.onStartup.addListener(restore);
}

/** A click on a signal opens its pair in Glot Studio. */
async function open(rest: string): Promise<void> {
  await chrome.notifications.clear(`${NOTICE}${rest}`);
  const w = (await load()).watches.find((x) => rest.startsWith(`${x.id}|`));
  const catalog = await loadCatalog();
  const market = w && marketFor(pairOf(w.symbol), catalog);
  const link = market && studioLink(market, w.timeframe, catalog);
  await chrome.tabs.create({ url: link ?? STUDIO });
}
