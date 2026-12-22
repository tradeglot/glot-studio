// Problems view: diagnostics of every open file with their GLT- codes; click to jump.
// Errors and warnings are both sell orange (brand skill §4.6); the icon tells them apart.
import { MarkerSeverity, type DiagnosticsEvent, type MarkerData } from "@glot-studio/glot-language";
import { t } from "../i18n";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

export class ProblemsView implements PanelView {
  readonly id = "problems";
  readonly body = h("div", { class: "problems" });
  private byFile = new Map<string, MarkerData[]>();
  private onChange: () => void = () => undefined;

  constructor(
    private readonly pathOf: (uri: string) => string,
    private readonly reveal: (path: string, line: number, col: number) => void,
  ) {
    this.render();
  }

  title = () => t("panel.problems");
  badge = () => {
    const n = this.counts();
    return n.errors + n.warnings > 0 ? String(n.errors + n.warnings) : "";
  };

  /** Called after each update so the tab badge and status bar refresh. */
  onUpdate(fn: () => void): void {
    this.onChange = fn;
  }

  update(e: DiagnosticsEvent): void {
    const path = this.pathOf(e.uri);
    if (e.markers.length === 0) this.byFile.delete(path);
    else this.byFile.set(path, e.markers);
    this.render();
    this.onChange();
  }

  hasErrors(path: string): boolean {
    return (this.byFile.get(path) ?? []).some((m) => m.severity === MarkerSeverity.Error);
  }

  /** Plain-text diagnostics of one file, for the AI panel's context. */
  describe(path: string): string[] {
    return (this.byFile.get(path) ?? []).map((m) =>
      `${path}:${m.startLineNumber}:${m.startColumn} ${m.code ?? ""} ${m.message}`.trim(),
    );
  }

  counts(): { errors: number; warnings: number } {
    let errors = 0;
    let warnings = 0;
    for (const ms of this.byFile.values()) {
      for (const m of ms) {
        if (m.severity === MarkerSeverity.Error) errors++;
        else if (m.severity === MarkerSeverity.Warning) warnings++;
      }
    }
    return { errors, warnings };
  }

  private render(): void {
    clear(this.body);
    if (this.byFile.size === 0) {
      this.body.append(h("p", { class: "muted" }, t("problems.none")));
      return;
    }
    const list = h("ul", { class: "problem-list" });
    for (const [path, markers] of [...this.byFile].sort(([a], [b]) => a.localeCompare(b))) {
      for (const m of markers) {
        const error = m.severity === MarkerSeverity.Error;
        list.append(
          h(
            "li",
            {},
            h(
              "button",
              {
                class: error ? "problem error" : "problem warning",
                onclick: () => this.reveal(path, m.startLineNumber, m.startColumn),
              },
              h(
                "span",
                { class: "problem-icon", "aria-label": error ? "error" : "warning" },
                error ? "●" : "▲",
              ),
              m.code ? h("span", { class: "problem-code" }, m.code) : null,
              h("span", { class: "problem-message" }, m.message),
              h(
                "span",
                { class: "problem-where" },
                `${path}:${m.startLineNumber}:${m.startColumn}`,
              ),
            ),
          ),
        );
      }
    }
    this.body.append(list);
  }
}
