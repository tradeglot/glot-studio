// Extensions tab of the explorer (design §4.6, Extensions): the reviewed registry as a list with a
// search box, installed ones first. A line opens to its details and actions (extension-row.ts).
import type { ExtensionManager } from "../extensions/manager";
import type { RegistryEntry } from "../extensions/registry";
import { matchesQuery } from "../extensions/search";
import { t } from "../i18n";
import { h } from "./dom";
import { askConsent } from "./extension-consent";
import { button, extensionRow, type RowDeps } from "./extension-row";

export function extensionsView(mgr: ExtensionManager): HTMLElement {
  let opened: string | null = null;
  const list = h("div", { class: "ext-groups" });
  const status = h("p", { class: "muted ext-status", role: "status" });
  const search = h("input", {
    type: "search",
    name: "ext-search",
    placeholder: t("ext.search"),
    "aria-label": t("ext.search"),
  });
  const deps: RowDeps = {
    mgr,
    act: async (work) => {
      status.textContent = "";
      try {
        await work();
      } catch (e) {
        status.textContent = e instanceof Error ? e.message : String(e);
      }
    },
    show: (id) => {
      opened = id;
      render();
    },
  };

  const group = (title: string, entries: RegistryEntry[]) =>
    entries.length
      ? [
          h("h3", { class: "ext-group" }, title),
          h(
            "ul",
            { class: "ext-list" },
            ...entries.map(({ manifest: m }) => extensionRow(m, m.extension.id === opened, deps)),
          ),
        ]
      : [];
  const render = () => {
    const refocus = focusedButton(list);
    const found = mgr.entries.filter((e) =>
      matchesQuery(e.manifest, search.value, (k) => t(`ext.kind.${k}`)),
    );
    const isMine = (e: RegistryEntry) => !!mgr.mine(e.manifest.extension.id);
    const mine = found.filter(isMine);
    const rest = found.filter((e) => !isMine(e));
    list.replaceChildren(
      ...group(t("ext.group.installed", { count: mine.length }), mine),
      ...group(t("ext.group.available", { count: rest.length }), rest),
    );
    if (!found.length)
      list.append(
        h("p", { class: "muted ext-empty" }, mgr.entries.length ? t("ext.none") : t("ext.empty")),
      );
    refocus();
  };
  search.addEventListener("input", render);
  mgr.onChange(render);
  render();
  return h(
    "div",
    { class: "ext-view" },
    h("div", { class: "ext-search" }, search),
    status,
    list,
    h("p", { class: "muted ext-note" }, t("ext.note")),
    h(
      "div",
      { class: "ext-note" },
      button(t("ext.local.load"), "ext-load-folder", () => loadFolder(deps)),
    ),
  );
}

/** The list is drawn again after every change; this puts the keyboard focus back on the same
 * button, or on the extension's line when that button is gone. */
function focusedButton(list: HTMLElement): () => void {
  const el = document.activeElement;
  const id = el && list.contains(el) ? el.closest<HTMLElement>(".ext-row")?.dataset.ext : undefined;
  if (!id) return () => undefined;
  const action = (el as HTMLElement).dataset.action;
  return () => {
    const row = list.querySelector(`.ext-row[data-ext="${CSS.escape(id)}"]`);
    const same = row?.querySelector<HTMLElement>(`[data-action="${action}"]`);
    (same ?? row?.querySelector<HTMLElement>(".ext-open"))?.focus();
  };
}

/** A folder under development. The input is made fresh so picking the same folder reads it again. */
function loadFolder({ mgr, act, show }: RowDeps): void {
  const input = h("input", { type: "file" });
  input.webkitdirectory = true;
  input.addEventListener(
    "change",
    () =>
      void act(async () => {
        const { byPath, readFolder } = await import("../extensions/local");
        const entry = await readFolder(byPath(input.files ?? []));
        const m = entry.manifest;
        if (!(await askConsent(m, t("ext.local.title"), t("ext.local.note")))) return;
        show(m.extension.id);
        await mgr.installLocal(entry);
      }),
  );
  input.click();
}
