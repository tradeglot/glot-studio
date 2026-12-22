// Desktop app parts of the page: takes in files other programs changed when the window gets the
// focus back, and the "Desktop app" box in Settings.
import { t } from "../i18n";
import { h } from "../ui/dom";
import type { FileStore } from "../workspace/store";
import type { Workspace } from "../workspace/workspace";
import { desktop } from "./bridge";
import { DiskStore } from "./disk-store";

export function watchDisk(
  store: FileStore,
  ws: Workspace,
  setContent: (path: string, content: string) => void,
): void {
  if (!(store instanceof DiskStore)) return;
  let busy = false;
  window.addEventListener("focus", () => {
    if (busy) return;
    busy = true;
    void store
      .outside(ws.files)
      .then(async ({ changed, gone }) => {
        if (!changed.size && !gone.length) return;
        await ws.takeOutside(changed, gone);
        for (const [path, content] of changed) setContent(path, content);
      })
      .catch(() => undefined) // the folder is unreachable for now; the next focus looks again
      .finally(() => (busy = false));
  });
}

/** The Settings box, or null in a browser. */
export function desktopSettings(project: string): HTMLElement | null {
  const app = desktop();
  if (!app) return null;
  const button = (action: string, label: string, run: () => Promise<void>) =>
    h(
      "button",
      {
        type: "button",
        class: "btn btn-small",
        "data-action": action,
        onclick: () => void run().catch((e: unknown) => (status.textContent = String(e))),
      },
      label,
    );
  const status = h("small", { class: "muted", role: "status" });
  return h(
    "fieldset",
    { "data-desktop": app.os },
    h("legend", {}, t("desktop.title")),
    h("p", { class: "muted" }, t("desktop.files", { folder: app.folder })),
    button("desktop-folder", t("desktop.showFolder"), () => app.showFolder(project)),
    button("desktop-browser", t("desktop.openInBrowser"), () => app.openInBrowser()),
    h("p", { class: "muted" }, t("desktop.version", { version: app.version })),
    status,
  );
}
