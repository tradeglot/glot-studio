// Errors view: the error log (errors/log.ts) with a way out for each entry: go to the line, apply
// the language server's quick fix, ask the AI assistant for a fix (shown as a diff to accept or
// reject), copy a plain-text report, or send it to the TradeGlot team (errors/report.ts). Errors and warnings are sell orange (brand skill §4.6).
import { t, type MessageKey } from "../i18n";
import { describeEntry, type ErrorEntry, type ErrorLog } from "../errors/log";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

export interface ErrorActions {
  reveal: (path: string, line: number, col: number) => void;
  quickFix: (path: string, line: number, col: number) => void;
  fixWithAi: (report: string) => void;
  /** Send the entry to the TradeGlot team (asks first, code only with consent). */
  send: (e: ErrorEntry) => void;
}

const SOURCE: Record<ErrorEntry["source"], MessageKey> = {
  convert: "errors.source.convert",
  compile: "errors.source.compile",
  run: "errors.source.run",
  backtest: "errors.source.backtest",
};

export class ErrorsView implements PanelView {
  readonly id = "errors";
  readonly body = h("div", { class: "errors" });
  private showFixed = false;
  /** Called after each change so the tab badge refreshes. */
  onUpdate: () => void = () => undefined;

  constructor(
    private readonly log: ErrorLog,
    private readonly actions: ErrorActions,
  ) {
    log.onChange(() => {
      this.render();
      this.onUpdate();
    });
    this.render();
  }

  title = () => t("panel.errors");
  badge = () => {
    const n = this.log.openCount();
    return n > 0 ? String(n) : "";
  };

  private render(): void {
    clear(this.body);
    const all = this.log.list();
    const shown = all.filter((e) => this.showFixed || e.status === "open");
    const fixed = all.length - this.log.openCount();
    const bar = h(
      "div",
      { class: "errors-bar" },
      h("span", { class: "muted" }, t("errors.summary", { open: this.log.openCount(), fixed })),
      h("span", { class: "spacer" }),
      h(
        "label",
        { class: "check" },
        h("input", {
          type: "checkbox",
          checked: this.showFixed,
          onchange: (e: Event) => {
            this.showFixed = (e.target as HTMLInputElement).checked;
            this.render();
          },
        }),
        t("errors.showFixed"),
      ),
      fixed
        ? h(
            "button",
            { class: "btn btn-small", onclick: () => this.log.clearFixed() },
            t("errors.clearFixed"),
          )
        : null,
    );
    this.body.append(bar);
    if (shown.length === 0) {
      this.body.append(h("p", { class: "muted" }, t("errors.none")));
      return;
    }
    const list = h("ul", { class: "problem-list errors-list" });
    for (const e of shown) list.append(this.row(e));
    this.body.append(list);
  }

  private row(e: ErrorEntry): HTMLElement {
    const where = e.path ? `${e.path}${e.line ? `:${e.line}` : ""}` : "";
    const act = (key: MessageKey, action: string, fn: () => void) =>
      h("button", { class: "btn btn-small btn-ghost", "data-action": action, onclick: fn }, t(key));
    const line = e.line ?? 1;
    const col = e.col ?? 1;
    return h(
      "li",
      {
        class: `error-entry ${e.severity}`,
        "data-status": e.status,
        "data-source": e.source,
      },
      h(
        "div",
        { class: "error-head" },
        h(
          "span",
          { class: "problem-icon", "aria-hidden": "true" },
          e.status === "fixed" ? "✓" : e.severity === "error" ? "●" : "▲",
        ),
        h("span", { class: "error-source" }, t(SOURCE[e.source])),
        e.code ? h("span", { class: "problem-code" }, e.code) : null,
        h("span", { class: "problem-message" }, e.message),
        h("span", { class: "problem-where" }, where),
        h(
          "time",
          { class: "muted", datetime: new Date(e.at).toISOString() },
          new Date(e.at).toTimeString().slice(0, 5),
        ),
      ),
      e.status === "open"
        ? h(
            "div",
            { class: "error-actions" },
            e.path
              ? act("errors.goto", "error-goto", () => this.actions.reveal(e.path!, line, col))
              : null,
            e.path && e.source === "compile"
              ? act("errors.quickFix", "error-quickfix", () =>
                  this.actions.quickFix(e.path!, line, col),
                )
              : null,
            act("errors.fixAi", "error-ai", () => this.actions.fixWithAi(describeEntry(e))),
            act("errors.copy", "error-copy", () => void copy(describeEntry(e))),
            act("errors.send", "error-send", () => this.actions.send(e)),
          )
        : null,
    );
  }
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // clipboard blocked: nothing else to do
  }
}
