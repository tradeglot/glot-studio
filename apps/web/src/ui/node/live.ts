// A section of the Node workspace that reads its data again by itself while it is on the screen, draws only what
// changed, and says plainly when there is nothing to show.
import { AccountError } from "../../account/api";
import { t } from "../../i18n";
import { h } from "../dom";
import { keepNode } from "./offer";
import { NODE_HASH } from "./sections";

const PACE_MS = 30_000;

/** The server has the network, but this person has not joined it yet. */
const notJoined = (e: unknown): boolean => e instanceof AccountError && e.code === "not_open";

function problem(e: unknown): HTMLElement {
  const status = e instanceof AccountError ? e.status : 0;
  if (notJoined(e))
    return h(
      "div",
      { class: "node-stop" },
      h("p", { role: "status" }, t("node.join")),
      h("a", { class: "btn btn-primary", href: NODE_HASH }, t("node.join.go")),
    );
  if (status === 401)
    return h(
      "div",
      { class: "node-stop" },
      h("p", { role: "status" }, t("node.signIn")),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-primary",
          onclick: () =>
            document.querySelector<HTMLElement>('.header [data-action="sign-in"]')?.click(),
        },
        t("acct.id.signIn"),
      ),
    );
  return h(
    "p",
    { class: "node-stop", role: "status" },
    t(status === 404 ? "node.closed" : "mach.failed"),
  );
}

export abstract class LiveView<T> {
  readonly el = h("div", { class: "node-section" });
  protected data: T | null = null;
  private shown = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private open = false;
  private round = 0;

  protected abstract load(): Promise<T>;
  protected abstract draw(data: T): (Node | null)[];
  /** Changes when the picture must change even though the data did not. */
  protected mark(): unknown {
    return null;
  }
  protected pace(): number {
    return PACE_MS;
  }

  show(on: boolean): void {
    if (on === this.open) return;
    this.open = on;
    clearTimeout(this.timer);
    if (!on) return;
    if (!this.data) this.el.replaceChildren(h("p", { class: "muted" }, t("node.loading")));
    void this.read();
  }

  /** Reads everything again. An older answer that comes late is dropped. */
  protected async read(): Promise<void> {
    clearTimeout(this.timer);
    const round = ++this.round;
    try {
      const data = await this.load();
      if (round !== this.round) return;
      this.data = data;
      keepNode(true);
      this.paint();
    } catch (e) {
      if (round !== this.round) return;
      if (e instanceof AccountError && e.status === 404 && !notJoined(e)) keepNode(false);
      // What was read before stays; it is at most a few minutes old.
      if (!this.data) this.el.replaceChildren(problem(e));
    }
    if (this.open) this.timer = setTimeout(() => void this.read(), this.pace());
  }

  protected paint(): void {
    if (!this.data) return;
    const sign = JSON.stringify([this.data, this.mark()]);
    if (sign === this.shown) return;
    this.shown = sign;
    const focused = this.el.contains(document.activeElement) ? document.activeElement!.id : "";
    const opened = [...this.el.querySelectorAll("details[open] > summary")].map((s) => s.id);
    this.el.replaceChildren(...this.draw(this.data).filter((x): x is Node => x !== null));
    for (const id of opened) {
      const box = document.getElementById(id)?.parentElement;
      if (box instanceof HTMLDetailsElement) box.open = true;
    }
    if (focused) document.getElementById(focused)?.focus();
  }

  protected redraw(): void {
    this.shown = "";
    this.paint();
  }
}
