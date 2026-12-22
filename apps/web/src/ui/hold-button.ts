// Hold button: fires only after
// the pointer or Enter/Space is held for the whole time (0.5 s by default, 1 s for close all).
// A short click does nothing. A fill grows across the button while held; letting go early,
// leaving the button or losing focus cancels. The hold length is announced through
// `aria-describedby`.
import { t } from "../i18n";
import { h } from "./dom";

export interface HoldOptions {
  /** Button text (also its accessible name). */
  label: string;
  onFire: () => void;
  /** Hold length in milliseconds; default 500. */
  ms?: number;
  className?: string;
}

let nextId = 1;

export class HoldButton {
  /** Wrapper holding the button and its hidden description; append this. */
  readonly el: HTMLElement;
  readonly button: HTMLButtonElement;
  private readonly text = h("span", { class: "hold-text" });
  private readonly fill = h("span", { class: "hold-fill", "aria-hidden": "true" });
  private timer: ReturnType<typeof setTimeout> | undefined;
  readonly ms: number;

  constructor(private readonly opts: HoldOptions) {
    this.ms = opts.ms ?? 500;
    const id = `hold-hint-${nextId++}`;
    const seconds = (this.ms / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 });
    const hint = h("span", { id, class: "sr-only" }, t("hold.hint", { s: seconds }));
    this.button = h(
      "button",
      {
        type: "button",
        class: `hold-button ${opts.className ?? ""}`.trim(),
        "aria-describedby": id,
      },
      this.fill,
      this.text,
    );
    this.button.style.setProperty("--hold-ms", `${this.ms}ms`);
    this.text.textContent = opts.label;
    this.el = h("span", { class: "hold-wrap" }, this.button, hint);
    this.bind();
  }

  setLabel(label: string): void {
    if (this.text.textContent !== label) this.text.textContent = label;
  }

  setDisabled(disabled: boolean): void {
    if (disabled) this.cancel();
    this.button.disabled = disabled;
  }

  get holding(): boolean {
    return this.timer !== undefined;
  }

  /** Starts a hold (also used by Enter held in a field of the same form). */
  start(): void {
    if (this.button.disabled || this.timer !== undefined) return;
    this.button.dataset.holding = "true";
    this.timer = setTimeout(() => {
      this.timer = undefined;
      delete this.button.dataset.holding;
      this.opts.onFire();
    }, this.ms);
  }

  cancel(): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    delete this.button.dataset.holding;
  }

  private bind(): void {
    const b = this.button;
    b.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      b.focus();
      this.start();
    });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) {
      b.addEventListener(ev, () => this.cancel());
    }
    // A click alone never sends.
    b.addEventListener("click", (e) => e.preventDefault());
    b.addEventListener("contextmenu", (e) => e.preventDefault()); // long press on touch screens
    b.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      if (!e.repeat) this.start();
    });
    b.addEventListener("keyup", (e) => {
      if (e.key === "Enter" || e.key === " ") this.cancel();
    });
    b.addEventListener("blur", () => this.cancel());
  }
}
