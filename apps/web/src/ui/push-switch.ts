// "Phone and browser notifications" switch for server price alerts (`trader/push.ts`). Shown only
// when signed in; the status line under it says plainly when the browser cannot, the person
// blocked notifications, or TradeGlot has not switched push on yet.
import { t, type MessageKey } from "../i18n";
import { currentPush, disablePush, enablePush, type PushEnv, type PushState } from "../trader/push";
import { h } from "./dom";

const NOTE: Record<PushState, MessageKey> = {
  on: "auto.push.note.on",
  off: "auto.push.note.off",
  unsupported: "auto.push.note.unsupported",
  blocked: "auto.push.note.blocked",
  push_off: "auto.push.note.pushOff",
  error: "auto.push.note.error",
};

export class PushSwitch {
  readonly el: HTMLElement;
  private readonly button = h("button", {
    type: "button",
    role: "switch",
    class: "push-switch-btn",
    "aria-checked": "false",
    "aria-describedby": "push-switch-note",
  });
  private readonly note = h("p", {
    class: "push-switch-note muted",
    id: "push-switch-note",
    role: "status",
  });
  private state: PushState = "off";

  constructor(private readonly env: PushEnv) {
    this.button.append(
      h("span", { class: "push-switch-knob", "aria-hidden": "true" }),
      t("auto.push.label"),
    );
    this.el = h("div", { class: "push-switch", hidden: true }, this.button, this.note);
    this.button.addEventListener("click", () => void this.toggle());
  }

  /** Shows the switch (signed in) with the browser's current state. */
  async show(): Promise<void> {
    this.el.hidden = false;
    this.paint(await currentPush(this.env).catch((): PushState => "error"));
  }

  private async toggle(): Promise<void> {
    this.button.disabled = true;
    this.note.textContent = t("auto.push.note.busy");
    const next = this.state === "on" ? await disablePush(this.env) : await enablePush(this.env);
    this.paint(next);
  }

  private paint(s: PushState): void {
    this.state = s;
    this.el.dataset.state = s;
    this.button.setAttribute("aria-checked", String(s === "on"));
    this.button.disabled = s === "unsupported" || s === "blocked";
    this.note.textContent = t(NOTE[s]);
  }
}
