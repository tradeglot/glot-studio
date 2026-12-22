// Browser notifications for the Trader inbox and price alerts. Permission is asked only when the
// person presses the button; until it is granted nothing is shown outside the page.
import { desktop } from "../desktop/bridge";
import { t } from "../i18n";
import { h } from "./dom";

type State = "on" | "ask" | "blocked" | "none";

function state(): State {
  if (desktop()) return "on"; // the system asks and keeps the choice
  if (typeof Notification === "undefined") return "none";
  if (Notification.permission === "granted") return "on";
  return Notification.permission === "denied" ? "blocked" : "ask";
}

/** Shows a notification when the person has granted it; does nothing otherwise. */
export function notify(title: string, body: string): void {
  if (state() !== "on") return;
  const app = desktop();
  if (app) return void app.notify(title, body).catch(() => undefined);
  try {
    new Notification(title, { body, tag: `glot-${title}-${body}` });
  } catch {
    // some browsers only allow notifications from a service worker
  }
}

/** A button that asks for permission; it turns into a note once answered. */
export function notifyButton(): HTMLElement {
  const btn = h("button", { type: "button", class: "btn btn-small notify-btn" });
  const paint = () => {
    const s = state();
    btn.textContent = t(
      s === "on"
        ? "trader.notify.on"
        : s === "blocked"
          ? "trader.notify.blocked"
          : s === "none"
            ? "trader.notify.none"
            : "trader.notify.turnOn",
    );
    btn.dataset.state = s;
    btn.disabled = s !== "ask";
  };
  btn.addEventListener("click", () => {
    if (state() !== "ask") return;
    void Notification.requestPermission().then(paint, paint);
  });
  paint();
  return btn;
}
