// The line shown while an AI answer forms: moving dots, what the assistant is doing, a running
// clock and how long it usually takes. Past that time it says so, so a slow answer does not look
// like a broken page. Failures are shown by the caller as an error, never here.
import { t } from "../i18n";
import { h } from "./dom";
import { clockText, expectedWait, rangeText, recordWait, type WaitRange } from "./wait-time";

/** Answers faster than this need no estimate. */
const DETAIL_AFTER_S = 1;

export class WaitLine {
  readonly el: HTMLElement;
  private readonly label = h("span", { class: "wait-label" });
  private readonly clock = h("span", { class: "wait-clock", "aria-hidden": "true" });
  private readonly detail = h("p", { class: "wait-detail", hidden: true });
  private readonly started = performance.now();
  private readonly range: WaitRange;
  private readonly timer: ReturnType<typeof setInterval>;

  /** `key` groups answers that take alike; `canStop`: the late text also points to the Stop button. */
  constructor(
    private readonly key: string,
    fallback: WaitRange,
    text: string,
    private readonly canStop = false,
  ) {
    this.range = expectedWait(key, fallback);
    const dots = h("span", { class: "wait-dots", "aria-hidden": "true" });
    dots.append(h("i"), h("i"), h("i"));
    this.el = h(
      "div",
      { class: "wait-line", role: "status" },
      h("p", { class: "wait-head" }, dots, this.label, this.clock),
      this.detail,
    );
    this.say(text);
    this.tick();
    this.timer = setInterval(() => this.tick(), 500);
  }

  private get seconds(): number {
    return (performance.now() - this.started) / 1000;
  }

  /** What the assistant is doing now. */
  say(text: string): void {
    if (this.label.textContent !== text) this.label.textContent = text;
  }

  private tick(): void {
    const s = this.seconds;
    this.clock.textContent = clockText(s);
    if (s < DETAIL_AFTER_S) return;
    const late = s > this.range.high;
    const text = !late
      ? t("wait.expected", { range: rangeText(this.range) })
      : t(this.canStop ? "wait.lateStop" : "wait.late");
    // Written only when it changes: screen readers read each change aloud.
    if (this.detail.textContent !== text) this.detail.textContent = text;
    this.detail.hidden = false;
    this.el.classList.toggle("wait-late", late);
  }

  /** Removes the line; `answered` keeps the time taken for the next estimate. */
  end(answered: boolean): void {
    clearInterval(this.timer);
    this.el.remove();
    if (answered) recordWait(this.key, this.seconds);
  }
}
