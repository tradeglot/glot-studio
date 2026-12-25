// Add a machine: one line to copy and paste there. Everything after that happens by itself, and the page
// shows it until the machine is ready.
import { accountApi } from "../../account/api";
import { t } from "../../i18n";
import { installLine, newCode, stageOf, type Machine, type Os } from "../../trader/machines";
import { h } from "../dom";
import { card } from "../portfolio/parts";
import { clock, errorText, stageNote } from "./machine-card";

export class AddMachine {
  readonly el = h("div", { class: "mach-add" });
  private os: Os = /Win/.test(navigator.userAgent) ? "win" : "mac";
  private code: { code: string; expiresAt: number } | null = null;
  private error = "";
  private readonly before: Set<string>;
  private found: Machine | null = null;

  /** `known`: machines already there, so the new one can be told apart. `done` leaves this page. */
  constructor(
    known: Machine[],
    private readonly done: () => void,
  ) {
    this.before = new Set(known.map((m) => m.id));
    this.draw();
    this.ask();
  }

  private ask(): void {
    this.error = "";
    this.code = null;
    newCode()
      .then(
        (c) => (this.code = c),
        (e: unknown) => (this.error = errorText(e)),
      )
      .finally(() => this.draw());
  }

  update(machines: Machine[]): void {
    const found = machines.find((m) => !this.before.has(m.id)) ?? null;
    const same = JSON.stringify(found) === JSON.stringify(this.found);
    this.found = found;
    if (!same || (!found && this.code && Date.now() > this.code.expiresAt)) this.draw();
  }

  private draw(): void {
    const focused = this.el.contains(document.activeElement) ? document.activeElement!.id : "";
    const c = card("mach-add-card", t("mach.add.title"));
    c.body.append(...(this.found ? this.progress(this.found) : this.steps()));
    this.el.replaceChildren(
      h(
        "button",
        { type: "button", class: "btn mach-back", id: "mach-back", onclick: this.done },
        `← ${t("mach.back")}`,
      ),
      c.el,
    );
    if (focused) document.getElementById(focused)?.focus();
  }

  private steps(): HTMLElement[] {
    const old = this.code !== null && Date.now() > this.code.expiresAt;
    return [
      h("p", { class: "muted mach-phone" }, t("mach.add.phone")),
      h(
        "fieldset",
        { class: "mach-when" },
        h("legend", {}, t("mach.add.os")),
        ...(["mac", "win"] as const).map((os) =>
          h(
            "label",
            {},
            h("input", {
              type: "radio",
              name: "mach-os",
              id: `mach-os-${os}`,
              checked: os === this.os,
              onchange: () => ((this.os = os), this.draw()),
            }),
            t(`mach.add.${os}`),
          ),
        ),
      ),
      ...(this.os === "win"
        ? [h("p", { class: "muted", role: "status" }, t("mach.add.winLater"))]
        : this.paste(old)),
    ];
  }

  /** Where to paste the line, the line itself, and how long it still works. */
  private paste(old: boolean): HTMLElement[] {
    return [
      h(
        "ol",
        { class: "mach-steps" },
        h("li", {}, t("mach.add.open.mac")),
        h("li", {}, t("mach.add.paste.mac"), this.code && !old ? this.line(this.code.code) : null),
      ),
      h(
        "p",
        { class: this.error || old ? "ac-refuse" : "muted", role: "status" },
        this.error ||
          (old
            ? t("mach.add.expired")
            : this.code
              ? `${t("mach.add.once", { time: clock(this.code.expiresAt) })} ${t("mach.add.wait")}`
              : t("mach.loading")),
      ),
      ...(this.error || old
        ? [
            h(
              "button",
              {
                type: "button",
                class: "btn btn-primary",
                id: "mach-again",
                onclick: () => this.ask(),
              },
              t("mach.add.again"),
            ),
          ]
        : []),
    ];
  }

  private line(code: string): HTMLElement {
    const text = installLine(this.os, code);
    const box = h("input", {
      class: "ac-input mach-line",
      id: "mach-line",
      readonly: true,
      value: text,
      "aria-label": t("mach.add.line"),
      onfocus: () => box.select(),
    });
    const copy = h(
      "button",
      {
        type: "button",
        class: "btn btn-primary",
        id: "mach-copy",
        onclick: () => {
          // Without the clipboard the line is selected, ready for the person's own copy.
          if (!navigator.clipboard) return box.focus();
          navigator.clipboard.writeText(text).then(
            () => (copy.textContent = t("mach.add.copied")),
            () => box.focus(),
          );
        },
      },
      t("mach.add.copy"),
    );
    return h("div", { class: "mach-line-row" }, box, copy);
  }

  private progress(m: Machine): HTMLElement[] {
    const ready = stageOf(m) === "ready";
    const failed = h("p", { class: "ac-refuse", role: "status" });
    return [
      h(
        "p",
        { class: "mach-found", role: "status" },
        `${m.name}: ${t(`mach.stage.${stageOf(m)}`)}`,
      ),
      ...stageNote(m),
      ...(ready
        ? [
            h(
              "button",
              {
                type: "button",
                class: "btn btn-primary",
                id: "mach-use",
                onclick: () =>
                  void accountApi("account/own-ai", { method: "PUT", body: { on: true } }).then(
                    this.done,
                    (e: unknown) => (failed.textContent = errorText(e)),
                  ),
              },
              t("mach.useOwn"),
            ),
            failed,
          ]
        : []),
    ];
  }
}
