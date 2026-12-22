// New file wizard: pick what to write (indicator, strategy, expert, library) and a name; the
// file starts from a working template that runs on the sample data.
import { t } from "../i18n";
import { FILE_TEMPLATES, type TemplateKind } from "../workspace/templates";
import { h } from "./dom";

const KINDS = Object.keys(FILE_TEMPLATES) as TemplateKind[];

/** Resolves to `{path, content}`, or null when cancelled. */
export function askNewFile(
  existing: Set<string>,
): Promise<{ path: string; content: string } | null> {
  const name = h("input", {
    name: "path",
    required: true,
    value: "src/my-indicator.glot",
    spellcheck: "false",
    "aria-label": t("newFile.name"),
  });
  const error = h("p", { class: "dialog-error", role: "alert", hidden: true });
  let kind: TemplateKind = "indicator";
  const cards = KINDS.map((k) =>
    h(
      "label",
      { class: "template-card" },
      h("input", { type: "radio", name: "kind", value: k, checked: k === kind }),
      h("strong", {}, t(`newFile.kind.${k}`)),
      h("small", { class: "muted" }, t(`newFile.kind.${k}.hint`)),
    ),
  );
  const dialog = h(
    "dialog",
    { class: "dialog new-file", "aria-labelledby": "nf-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "nf-title" }, t("newFile.title")),
      h("div", { class: "template-cards", role: "radiogroup" }, ...cards),
      h("label", { class: "field" }, h("span", {}, t("newFile.name")), name),
      error,
      h(
        "div",
        { class: "dialog-actions" },
        h("button", { class: "btn", value: "cancel", formnovalidate: true }, t("common.cancel")),
        h("button", { class: "btn btn-primary", value: "create" }, t("newFile.create")),
      ),
    ),
  );
  dialog.addEventListener("change", (e) => {
    const target = e.target as HTMLInputElement;
    if (target.name !== "kind") return;
    const before = `src/my-${kind}.glot`;
    kind = target.value as TemplateKind;
    if (name.value === before) name.value = `src/my-${kind}.glot`;
  });
  dialog.querySelector("form")!.addEventListener("submit", (e) => {
    const submitter = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.value !== "create") return;
    const path = name.value.trim();
    const problem = !/\.(glot|csv|json|md|txt)$/.test(path)
      ? t("newFile.badExt")
      : existing.has(path)
        ? t("newFile.exists", { path })
        : "";
    if (problem) {
      e.preventDefault();
      error.textContent = problem;
      error.hidden = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  name.select();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (dialog.returnValue !== "create") return resolve(null);
      const path = name.value.trim();
      resolve({ path, content: path.endsWith(".glot") ? FILE_TEMPLATES[kind] : "" });
    });
  });
}
