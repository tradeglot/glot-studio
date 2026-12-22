// Outline section under the file list: the declarations of the active Glot file; click to go.
import { t } from "../i18n";
import { outline, type OutlineKind } from "../workspace/outline";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";

const MARK: Record<OutlineKind, string> = {
  program: "◆",
  input: "in",
  const: "K",
  type: "T",
  fn: "ƒ",
  event: "⚡",
  value: "=",
  plot: "∿",
  test: "✓",
};

export function outlineView(
  ws: Workspace,
  reveal: (path: string, line: number) => void,
): HTMLElement {
  const list = h("ul", { class: "outline-list", "aria-label": t("outline.title") });
  const section = h(
    "section",
    { class: "outline" },
    h("div", { class: "explorer-head" }, h("h2", {}, t("outline.title"))),
    list,
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const render = () => {
    clear(list);
    const path = ws.active;
    if (!path?.endsWith(".glot")) {
      list.append(h("li", { class: "muted outline-empty" }, t("outline.none")));
      return;
    }
    const items = outline(ws.files.get(path) ?? "");
    if (items.length === 0)
      list.append(h("li", { class: "muted outline-empty" }, t("outline.empty")));
    for (const it of items) {
      list.append(
        h(
          "li",
          {},
          h(
            "button",
            {
              class: `outline-item ${it.kind}`,
              title: `${t(`outline.kind.${it.kind}`)} · ${t("tests.line", { line: it.line })}`,
              onclick: () => reveal(path, it.line),
            },
            h("span", { class: "outline-mark", "aria-hidden": "true" }, MARK[it.kind]),
            h("span", { class: "outline-name" }, it.name),
          ),
        ),
      );
    }
  };
  ws.onChange(render);
  ws.onEdit(() => {
    clearTimeout(timer);
    timer = setTimeout(render, 250);
  });
  render();
  return section;
}
