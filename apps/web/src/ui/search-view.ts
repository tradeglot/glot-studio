// Search view (activity "Search"): find text across the project's files; results grouped by
// file, the match highlighted, click to open the file at that line.
import { t } from "../i18n";
import { MAX_MATCHES, searchFiles, type SearchMatch } from "../workspace/search";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";

export function searchView(
  ws: Workspace,
  reveal: (path: string, line: number, col: number) => void,
): { el: HTMLElement; focus: () => void } {
  const input = h("input", {
    type: "search",
    class: "search-input",
    placeholder: t("search.placeholder"),
    "aria-label": t("search.placeholder"),
  });
  const opt = (key: "case" | "word" | "regex", label: string) =>
    h(
      "label",
      { class: "search-opt", title: t(`search.opt.${key}`) },
      h("input", { type: "checkbox", name: key }),
      label,
    );
  const opts = h(
    "div",
    { class: "search-opts" },
    opt("case", "Aa"),
    opt("word", "ab"),
    opt("regex", ".*"),
  );
  const results = h("div", { class: "search-results", "aria-live": "polite" });
  const checked = (k: string) =>
    (opts.querySelector(`input[name=${k}]`) as HTMLInputElement).checked;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    clear(results);
    const q = input.value;
    if (!q) return;
    const found = searchFiles(ws.files, q, {
      caseSensitive: checked("case"),
      wholeWord: checked("word"),
      regex: checked("regex"),
    });
    if (typeof found === "string") {
      results.append(
        h("p", { class: "search-error", role: "alert" }, t("search.badRegex", { error: found })),
      );
      return;
    }
    const files = new Set(found.map((m) => m.path));
    results.append(
      h(
        "p",
        { class: "muted search-count" },
        found.length === 0
          ? t("search.none")
          : t(found.length >= MAX_MATCHES ? "search.countMax" : "search.count", {
              matches: found.length,
              files: files.size,
            }),
      ),
    );
    for (const path of files) {
      const group = h("ul", { class: "search-group" });
      for (const m of found.filter((x) => x.path === path)) group.append(row(m));
      results.append(h("div", { class: "search-file" }, h("h3", {}, path), group));
    }
  };
  const row = (m: SearchMatch) => {
    const start = Math.max(0, m.col - 1 - 30);
    const before = (start > 0 ? "…" : "") + m.text.slice(start, m.col - 1).trimStart();
    const hit = m.text.slice(m.col - 1, m.col - 1 + m.length);
    const after = m.text.slice(m.col - 1 + m.length, m.col - 1 + m.length + 60);
    return h(
      "li",
      {},
      h(
        "button",
        { class: "search-hit", onclick: () => reveal(m.path, m.line, m.col) },
        h("span", { class: "search-line" }, String(m.line)),
        h("span", { class: "search-text" }, before, h("mark", {}, hit), after),
      ),
    );
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(run, 150);
  };
  input.addEventListener("input", later);
  opts.addEventListener("change", run);
  ws.onEdit(later);
  ws.onChange(later);
  const el = h(
    "section",
    { class: "search" },
    h("div", { class: "explorer-head" }, h("h2", {}, t("search.title"))),
    h("div", { class: "search-box" }, input, opts),
    results,
  );
  return { el, focus: () => input.focus() };
}
