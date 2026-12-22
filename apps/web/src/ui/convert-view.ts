// Conversion panel: summary and report lines of the last Pine/MQL5/MQL4 conversion (compatibility.md).
// Clicking a line jumps to it in the converted file.
import { EngineError, ErrorCode, type ConvertResult } from "@glot-studio/engine-client";
import { t } from "../i18n";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

export class ConvertView implements PanelView {
  readonly id = "convert";
  readonly body = h("div", { class: "convert", "aria-live": "polite" });
  title = () => t("panel.convert");

  constructor(private readonly reveal: (path: string, line: number) => void) {
    this.body.append(h("p", { class: "muted" }, t("convert.empty")));
  }

  running(): void {
    clear(this.body);
    this.body.append(h("p", { class: "muted", "data-state": "running" }, t("convert.running")));
  }

  discarded(): void {
    clear(this.body);
    this.body.append(h("p", { class: "muted", "data-state": "discarded" }, t("convert.discarded")));
  }

  failed(e: unknown): void {
    clear(this.body);
    const offline = e instanceof EngineError && e.code === ErrorCode.NotSupportedHere;
    const glt = e instanceof EngineError ? (e.glt ?? null) : null;
    this.body.append(
      h(
        "div",
        { class: "backtest-error", role: "alert" },
        h(
          "p",
          {},
          glt ? h("span", { class: "problem-code" }, glt) : null,
          glt ? " " : "",
          offline ? t("convert.offline") : message(e),
        ),
        h("p", { class: "muted" }, offline ? t("convert.fix.offline") : t("convert.fix.generic")),
      ),
    );
  }

  show(path: string, r: ConvertResult): void {
    clear(this.body);
    const glotLine = new Map((r.lineMap ?? []).map(([src, out]) => [src, out]));
    const s = r.summary;
    this.body.append(
      h(
        "p",
        { "data-state": "done" },
        t("convert.done", {
          file: path,
          converted: s.converted.toLocaleString("en-US"),
          warnings: s.warnings.toLocaleString("en-US"),
          notConverted: s.notConverted.toLocaleString("en-US"),
        }),
      ),
      h("p", { class: "muted" }, t("convert.review")),
    );
    const items = r.items ?? [];
    if (items.length === 0) return;
    const list = h("ul", { class: "problem-list" });
    for (const it of items) {
      const target = glotLine.get(it.line) ?? 1;
      list.append(
        h(
          "li",
          {
            class: "problem",
            tabindex: 0,
            onclick: () => this.reveal(path, target),
          },
          it.code ? h("span", { class: "problem-code" }, it.code) : null,
          h("span", {}, it.message),
          h("span", { class: "problem-where" }, t("convert.sourceLine", { line: it.line })),
        ),
      );
    }
    this.body.append(list);
  }
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
