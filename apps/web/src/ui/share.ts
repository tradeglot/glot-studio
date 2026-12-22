// Share button and the read-only view of a shared link. The link carries the code in the URL
// fragment (workspace/share.ts); opening it loads the files into a memory project with a
// read-only editor, and "Copy into my project" adds them to the user's own browser project.
import { t } from "../i18n";
import type { Workspace } from "../workspace/workspace";
import { openStore } from "../workspace/store";
import {
  copyPath,
  encodeShare,
  shareable,
  SHARE_WARN_LENGTH,
  type SharedProject,
} from "../workspace/share";
import { h } from "./dom";

/** Builds the link for the project's Glot files and shows it in a dialog with Copy. */
export async function openShareDialog(ws: Workspace): Promise<void> {
  const files = shareable(ws.files);
  const count = Object.keys(files).length;
  const active = ws.active && ws.active in files ? ws.active : null;
  const hash = await encodeShare({ v: 1, files, active });
  const url = `${location.origin}${location.pathname}${hash}`;
  const field = h("input", {
    name: "share-url",
    readonly: true,
    value: url,
    "aria-label": t("share.link"),
  });
  const copied = h("span", { class: "muted", role: "status" });
  const copy = async () => {
    field.select();
    try {
      await navigator.clipboard.writeText(url);
      copied.textContent = t("share.copied");
    } catch {
      copied.textContent = t("share.copyManually");
    }
  };
  const dialog = h(
    "dialog",
    { class: "dialog share", "aria-labelledby": "share-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "share-title" }, t("share.title")),
      h("p", {}, t("share.files", { count: count.toLocaleString("en-US") })),
      h("label", { class: "field" }, h("span", {}, t("share.link")), field),
      h("p", { class: "muted" }, t("share.privacy")),
      url.length > SHARE_WARN_LENGTH
        ? h(
            "p",
            { class: "dialog-error" },
            t("share.long", { chars: url.length.toLocaleString("en-US") }),
          )
        : "",
      h(
        "div",
        { class: "dialog-actions" },
        copied,
        h("button", { class: "btn", value: "close" }, t("common.close")),
        h(
          "button",
          {
            class: "btn btn-primary",
            type: "button",
            "data-action": "copy-share",
            onclick: () => void copy(),
          },
          t("share.copy"),
        ),
      ),
    ),
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  field.select();
}

/** The strip above the workbench while a shared link is open. */
export function sharedBanner(shared: SharedProject, project: string): HTMLElement {
  const count = Object.keys(shared.files).length;
  const status = h("span", { class: "muted", role: "status" });
  const copyIn = async () => {
    const store = await openStore(project);
    const existing = new Set(await store.list());
    for (const [p, c] of Object.entries(shared.files)) {
      const path = copyPath(p, existing);
      existing.add(path);
      await store.write(path, c);
    }
    status.textContent = t("share.copiedIn");
    location.replace(`${location.pathname}${location.search}`);
  };
  return h(
    "div",
    { class: "shared-banner", "data-shared": "true" },
    h("strong", {}, t("share.readOnly")),
    h("span", {}, t("share.readOnly.detail", { count: count.toLocaleString("en-US") })),
    status,
    h(
      "button",
      {
        class: "btn btn-primary",
        "data-action": "copy-into-project",
        onclick: () => void copyIn(),
      },
      t("share.copyIn"),
    ),
    h(
      "a",
      { class: "btn btn-ghost", href: `${location.pathname}${location.search}` },
      t("share.leave"),
    ),
  );
}
