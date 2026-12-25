// Explorer: the project's files, open on click, new file, delete; Search and Extensions tabs.
import { t } from "../i18n";
import type { Workspace } from "../workspace/workspace";
import { importPrices } from "./import-prices";
import { askNewFile } from "./new-file-dialog";
import { clear, h } from "./dom";
import { icon } from "./layout";
import { outlineView } from "./outline-view";
import { PENCIL } from "./script-name";
import { searchView } from "./search-view";

/** Tabs that extensions add to the explorer (`location = "side"`). */
export interface SidePanes {
  /** `onShow` runs with true when the tab is opened and false when another one is. */
  add(id: string, title: string, body: HTMLElement, onShow: (visible: boolean) => void): void;
  remove(id: string): void;
}

export function mountExplorer(
  host: HTMLElement,
  ws: Workspace,
  onError: (m: string) => void,
  onPrices: (path: string, bars: number) => void = () => undefined,
  reveal: (path: string, line: number, col: number) => void = () => undefined,
  extensions: HTMLElement | null = null,
  rename: ((path: string) => void) | null = null,
): SidePanes {
  const list = h("ul", { class: "file-list", role: "tree" });
  const newFile = h(
    "button",
    {
      class: "btn btn-small",
      "data-action": "new-file",
      onclick: async () => {
        const picked = await askNewFile(new Set(ws.files.keys()));
        if (!picked) return;
        try {
          await ws.create(picked.path, picked.content);
        } catch (e) {
          onError(e instanceof Error ? e.message : String(e));
        }
      },
    },
    t("explorer.newFile"),
  );
  const filesPane = h(
    "div",
    { class: "explorer-pane", "data-pane": "files" },
    h("div", { class: "explorer-head" }, h("h2", {}, t("explorer.title")), newFile),
    importPrices(host, ws, onError, onPrices),
    list,
    outlineView(ws, (p, l) => reveal(p, l, 1)),
  );
  const search = searchView(ws, reveal);
  const searchPane = h(
    "div",
    { class: "explorer-pane", "data-pane": "search", hidden: true },
    search.el,
  );
  const extPane = h("div", { class: "explorer-pane", "data-pane": "extensions", hidden: true });
  if (extensions) extPane.append(extensions);
  interface Pane {
    el: HTMLElement;
    onShow?: (visible: boolean) => void;
  }
  const panes = new Map<string, Pane>([
    ["files", { el: filesPane }],
    ["search", { el: searchPane, onShow: (on) => on && search.focus() }],
    ["extensions", { el: extPane }],
  ]);
  let shown = "files";
  const tab = (pane: string, label: string) =>
    h(
      "button",
      {
        class: "explorer-tab",
        role: "tab",
        "data-pane": pane,
        "aria-selected": String(pane === "files"),
        onclick: () => show(pane),
      },
      label,
    );
  const tabs = h(
    "div",
    { class: "explorer-tabs", role: "tablist" },
    tab("files", t("explorer.title")),
    tab("search", t("search.title")),
    extensions ? tab("extensions", t("ext.title")) : null,
  );
  const show = (pane: string) => {
    if (pane !== shown) panes.get(shown)?.onShow?.(false);
    for (const [id, p] of panes) p.el.hidden = id !== pane;
    tabs.querySelectorAll<HTMLElement>(".explorer-tab").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.pane === pane));
    });
    // Search takes the focus every time; the others only need to know when they open.
    if (pane !== shown || pane === "search") panes.get(pane)?.onShow?.(true);
    shown = pane;
  };
  // Ctrl/Cmd+Shift+F opens Search, as in VS Code.
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      show("search");
    }
  });
  host.append(tabs, filesPane, searchPane, extPane);

  const render = () => {
    clear(list);
    if (ws.files.size === 0) list.append(h("li", { class: "muted" }, t("explorer.empty")));
    for (const path of ws.files.keys()) {
      const active = path === ws.active;
      list.append(
        h(
          "li",
          {
            class: active ? "file active" : "file",
            role: "treeitem",
            "aria-selected": String(active),
          },
          h("button", { class: "file-open", title: path, onclick: () => ws.open(path) }, path),
          rename &&
            h(
              "button",
              {
                class: "file-delete file-rename",
                title: `${t("script.rename")} ${path}`,
                "aria-label": `${t("script.rename")} ${path}`,
                onclick: () => rename(path),
              },
              icon(PENCIL),
            ),
          h(
            "button",
            {
              class: "file-delete",
              title: `${t("explorer.delete")} ${path}`,
              "aria-label": `${t("explorer.delete")} ${path}`,
              onclick: () => {
                if (confirm(`${t("explorer.delete")} ${path}?`)) void ws.remove(path);
              },
            },
            "×",
          ),
        ),
      );
    }
  };
  ws.onChange(render);
  render();

  return {
    add(id, title, body, onShow) {
      const el = h("div", { class: "explorer-pane", "data-pane": id, hidden: true }, body);
      panes.set(id, { el, onShow });
      tabs.append(tab(id, title));
      host.append(el);
    },
    remove(id) {
      if (shown === id) show("extensions");
      panes.get(id)?.el.remove();
      panes.delete(id);
      tabs.querySelector(`[data-pane="${CSS.escape(id)}"]`)?.remove();
    },
  };
}
