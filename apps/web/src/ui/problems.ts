// Problems view: diagnostics of every open file with their GLT- codes; click to jump.
// Errors come first, then warnings, each group under a line that says whether the program still
// runs. Both are sell orange (brand skill §4.6); the word, the icon and a filled or outlined tag
// tell them apart.
import { MarkerSeverity, type DiagnosticsEvent, type MarkerData } from "@glot-studio/glot-language";
import { explain } from "../errors/problem-text";
import { t } from "../i18n";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

/** `code` between backticks as code. */
const inlineCode = (text: string): (string | HTMLElement)[] =>
  text.split("`").map((part, i) => (i % 2 ? h("code", {}, part) : part));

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
    return [n.errors ? `● ${n.errors}` : "", n.warnings ? `▲ ${n.warnings}` : ""]
      .filter(Boolean)
      .join(" ");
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
      [
        `${path}:${m.startLineNumber}:${m.startColumn}`,
        m.severity === MarkerSeverity.Error ? "error" : "warning",
        m.code,
        m.message,
      ]
        .filter(Boolean)
        .join(" "),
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
    const all = [...this.byFile]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([path, markers]) => markers.map((m) => ({ path, m })));
    const isError = (x: { m: MarkerData }) => x.m.severity === MarkerSeverity.Error;
    this.group("error", all.filter(isError));
    this.group(
      "warning",
      all.filter((x) => !isError(x)),
    );
  }

  private group(kind: "error" | "warning", items: { path: string; m: MarkerData }[]): void {
    if (items.length === 0) return;
    const error = kind === "error";
    const head = t(error ? "problems.errors.head" : "problems.warnings.head", { n: items.length });
    this.body.append(
      h("h4", { class: "problem-head" }, head),
      error ? "" : h("p", { class: "problem-note" }, t("problems.warnings.note")),
      h("ul", { class: "problem-list" }, ...items.map(({ path, m }) => this.row(kind, path, m))),
    );
  }

  private row(kind: "error" | "warning", path: string, m: MarkerData): HTMLElement {
    const error = kind === "error";
    const { message, fix } = explain(m);
    return h(
      "li",
      {},
      h(
        "button",
        {
          class: `problem ${kind}`,
          onclick: () => this.reveal(path, m.startLineNumber, m.startColumn),
        },
        h(
          "span",
          { class: "problem-tag" },
          h("span", { "aria-hidden": "true" }, error ? "● " : "▲ "),
          t(error ? "problems.error" : "problems.warning"),
        ),
        h(
          "span",
          { class: "problem-message" },
          ...inlineCode(message),
          fix
            ? h("span", { class: "problem-fix" }, ...inlineCode(t("problems.fix", { fix })))
            : null,
          h(
            "span",
            { class: "problem-where" },
            m.code ? h("span", { class: "problem-code" }, m.code) : null,
            ` ${path}:${m.startLineNumber}:${m.startColumn}`,
          ),
        ),
      ),
    );
  }
}
