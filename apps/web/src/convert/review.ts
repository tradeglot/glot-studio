// Review step of an import: the source and the converted Glot side by side, with the
// conversion report. A line picked on either side highlights its pair on the other (lineMap);
// a report item picks its source line. "Accept into project" adds the Glot file.
import type { ConvertLanguage, ConvertResult } from "@glot-studio/engine-client";
import { t } from "../i18n";
import { h } from "../ui/dom";

/** Pairs of (source line, Glot line), both 1-based, in each direction. */
export interface LinePairs {
  toGlot: (src: number) => number | null;
  toSource: (glot: number) => number | null;
}

/** Line pairs from a lineMap: an unmapped line takes the nearest mapped line above it. */
export function linePairs(lineMap: [number, number][]): LinePairs {
  const near = (pairs: [number, number][], line: number): number | null => {
    let hit: number | null = null;
    for (const [from, to] of pairs) if (from <= line) hit = to;
    return hit;
  };
  const fwd = [...lineMap].sort((a, b) => a[0] - b[0]);
  const back = lineMap.map(([s, g]) => [g, s] as [number, number]).sort((a, b) => a[0] - b[0]);
  return { toGlot: (s) => near(fwd, s), toSource: (g) => near(back, g) };
}

function pane(label: string, text: string, side: "source" | "glot"): HTMLElement {
  const list = h("ol", { class: "code-lines" });
  text
    .replace(/\n$/, "")
    .split("\n")
    .forEach((line, k) => {
      const notConverted = side === "glot" && /^\s*\/\/ not converted/.test(line);
      list.append(
        h("li", { "data-line": k + 1, class: notConverted ? "line-miss" : null }, line || " "),
      );
    });
  return h(
    "section",
    { class: "review-pane", "data-side": side },
    h("h3", {}, label),
    h("div", { class: "review-code" }, list),
  );
}

function mark(p: HTMLElement, line: number | null): void {
  p.querySelector("li.line-picked")?.classList.remove("line-picked");
  if (line === null) return;
  const li = p.querySelector<HTMLElement>(`li[data-line="${line}"]`);
  if (!li) return;
  li.classList.add("line-picked");
  li.scrollIntoView?.({ block: "center" });
}

/** Shows the review; resolves true when the user accepts the result into the project. */
export function reviewConversion(opts: {
  source: string;
  language: ConvertLanguage;
  name: string;
  result: ConvertResult;
}): Promise<boolean> {
  const { source, language, name, result } = opts;
  const pairs = linePairs(result.lineMap ?? []);
  const src = pane(t(`convert.lang.${language}`), source, "source");
  const glot = pane(name, result.glot, "glot");
  const pick = (side: "source" | "glot", line: number) => {
    const other = side === "source" ? pairs.toGlot(line) : pairs.toSource(line);
    mark(side === "source" ? src : glot, line);
    mark(side === "source" ? glot : src, other);
  };
  for (const [p, side] of [
    [src, "source"],
    [glot, "glot"],
  ] as const) {
    p.addEventListener("click", (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>("li[data-line]");
      if (li) pick(side, Number(li.dataset.line));
    });
  }
  for (const it of result.items ?? []) {
    src.querySelector(`li[data-line="${it.line}"]`)?.classList.add(`line-${it.severity}`);
  }
  const items = h("ul", { class: "problem-list review-items" });
  for (const it of result.items ?? []) {
    items.append(
      h(
        "li",
        { class: "problem", tabindex: 0, onclick: () => pick("source", it.line) },
        it.code ? h("span", { class: "problem-code" }, it.code) : null,
        h("span", {}, it.message),
        h("span", { class: "problem-where" }, t("convert.sourceLine", { line: it.line })),
      ),
    );
  }
  const s = result.summary;
  const dialog = h(
    "dialog",
    { class: "dialog dialog-review", "aria-labelledby": "review-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "review-title" }, t("convert.reviewTitle")),
      h(
        "p",
        { class: "muted", "data-state": "review" },
        t("convert.reviewSummary", {
          converted: s.converted.toLocaleString("en-US"),
          warnings: s.warnings.toLocaleString("en-US"),
          notConverted: s.notConverted.toLocaleString("en-US"),
        }),
      ),
      h("div", { class: "review-panes" }, src, glot),
      (result.items ?? []).length ? items : null,
      h(
        "div",
        { class: "dialog-actions" },
        h("button", { class: "btn", value: "discard", formnovalidate: true }, t("convert.discard")),
        h("button", { class: "btn btn-primary", value: "accept" }, t("convert.accept")),
      ),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "accept");
    });
  });
}
