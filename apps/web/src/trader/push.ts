// Phone and browser notifications for server price alerts (TradeGlot ID K6): a small service
// worker (`public/sw.js`) receives TradeGlot ID's empty pushes and shows the alerts that fired.
// Turning it on asks for notification permission, registers the worker, subscribes with ID's
// public key (`/api/push/public-key`, passed to ID by the Studio Worker) and hands the
// subscription to `/api/account/push/subscribe`; turning it off undoes both. While it is on, the
// in-page alert checker shows toasts only, so one crossing does not notify twice.
import { AccountError, accountApi } from "../account/api";
import { desktop } from "../desktop/bridge";

export const PUSH_KEY = "glot.push.v1";
export const SW_URL = "/sw.js";

export type PushState = "on" | "off" | "unsupported" | "blocked" | "push_off" | "error";

export interface PushEnv {
  fetch: typeof fetch;
  api: typeof accountApi;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  /** Null when the browser has no service workers or no Push API. */
  sw: ServiceWorkerContainer | null;
  notification: typeof Notification | null;
}

export function browserPushEnv(): PushEnv {
  let storage: PushEnv["storage"] = null;
  try {
    storage = localStorage;
  } catch {
    // storage blocked
  }
  // The desktop app's web view cannot receive pushes; the page notifies while the app is open.
  const ok =
    !desktop() &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window;
  return {
    fetch: (...a) => fetch(...a),
    api: accountApi,
    storage,
    sw: ok ? navigator.serviceWorker : null,
    notification: typeof Notification === "undefined" ? null : Notification,
  };
}

/** True when this browser said push is on (the local checker then shows toasts only). */
export function pushOn(storage: PushEnv["storage"]): boolean {
  try {
    return storage?.getItem(PUSH_KEY) === "on";
  } catch {
    return false;
  }
}

/** base64url (VAPID public key) to bytes for `applicationServerKey`. */
export function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(b64url.length / 4) * 4, "=");
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** ID's public key, or "push_off" when the owner has not created the keys yet (404). */
export async function publicKey(env: PushEnv): Promise<string | "push_off"> {
  const r = await env.fetch("/api/push/public-key", { credentials: "same-origin" });
  if (r.status === 404) return "push_off";
  const body = (await r.json().catch(() => ({}))) as { publicKey?: unknown };
  if (!r.ok || typeof body.publicKey !== "string") throw new Error(`push key: http ${r.status}`);
  return body.publicKey;
}

function remember(env: PushEnv, on: boolean): void {
  try {
    if (on) env.storage?.setItem(PUSH_KEY, "on");
    else env.storage?.removeItem(PUSH_KEY);
  } catch {
    // storage blocked
  }
}

/** What the switch shows now, without asking anything of the person. */
export async function currentPush(env: PushEnv): Promise<PushState> {
  if (!env.sw || !env.notification) return "unsupported";
  if (env.notification.permission === "denied") return "blocked";
  const reg = await env.sw.getRegistration(SW_URL).catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  const on = Boolean(sub) && pushOn(env.storage);
  return on ? "on" : "off";
}

/** Turns notifications on; the state it ends in. Asks for permission, so call it on a press. */
export async function enablePush(env: PushEnv): Promise<PushState> {
  if (!env.sw || !env.notification) return "unsupported";
  const key = await publicKey(env).catch(() => null);
  if (key === null) return "error";
  if (key === "push_off") return "push_off";
  const permission = await env.notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  try {
    const reg = await env.sw.register(SW_URL, { scope: "/" });
    await env.sw.ready;
    const old = await reg.pushManager.getSubscription();
    const sub =
      old ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(key),
      }));
    await env.api("account/push/subscribe", { method: "POST", body: sub.toJSON() });
    remember(env, true);
    return "on";
  } catch (e) {
    remember(env, false);
    return e instanceof AccountError && e.code === "push_off" ? "push_off" : "error";
  }
}

/** Turns notifications off in this browser and removes it from TradeGlot ID. */
export async function disablePush(env: PushEnv): Promise<PushState> {
  remember(env, false);
  if (!env.sw) return "unsupported";
  const reg = await env.sw.getRegistration(SW_URL).catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return "off";
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => false);
  await env
    .api("account/push/subscribe", { method: "DELETE", body: { endpoint } })
    .catch(() => undefined);
  return "off";
}
