// Editor tabs: one tab per opened file in this session. The cross, the middle button or the
// Delete key close a tab (the file stays in the project); a double click renames the file.
import { t } from "../i18n";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";

export function mountTabs(
  host: HTMLElement,
  ws: Workspace,
  onRename: () => void = () => undefined,
) {
  const opened: string[] = [];
  const close = (path: string) => {
    const i = opened.indexOf(path);
    if (i < 0 || opened.length < 2) return;
    opened.splice(i, 1);
    if (path === ws.active) ws.open(opened[Math.min(i, opened.length - 1)]!);
    else render();
  };
  // The cross is drawn inside the tab (a tab list may hold only tabs), so the click is told
  // apart here; from the keyboard it is the Delete key.
  const cross = (path: string) => {
    const el = h("span", { class: "tab-close", "aria-hidden": "true", title: t("tabs.close") });
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      close(path);
    });
    return el;
  };
  const render = () => {
    if (ws.active && !opened.includes(ws.active)) opened.push(ws.active);
    for (let i = opened.length - 1; i >= 0; i--) if (!ws.files.has(opened[i]!)) opened.splice(i, 1);
    clear(host);
    for (const path of opened) {
      const active = path === ws.active;
      host.append(
        h(
          "button",
          {
            class: active ? "tab active" : "tab",
            role: "tab",
            "aria-selected": String(active),
            title: path,
            "aria-keyshortcuts": opened.length > 1 ? "Delete" : null,
            onclick: () => ws.open(path),
            ondblclick: () => onRename(),
            onauxclick: (e: Event) => (e as MouseEvent).button === 1 && close(path),
            onkeydown: (e: Event) => {
              if ((e as KeyboardEvent).key !== "Delete") return;
              close(path);
              host.querySelector<HTMLElement>(".tab.active")?.focus();
            },
          },
          path.split("/").pop() ?? path,
          opened.length > 1 && cross(path),
        ),
      );
    }
  };
  ws.onRename((from, to) => {
    const i = opened.indexOf(from);
    if (i >= 0) opened[i] = to;
  });
  ws.onChange(render);
  render();
}
