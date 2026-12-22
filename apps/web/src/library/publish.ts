// Publishing a Glot file: the public name once, then title, description, who can use it, license
// and the author's statement of rights. The same fields edit a published script.
import { t } from "../i18n";
import { studyTitle } from "@glot-studio/run";
import { h } from "../ui/dom";
import type { Workspace } from "../workspace/workspace";
import {
  edit,
  LICENSES,
  publish,
  setUsername,
  type PublishBody,
  type ScriptPage,
  type Visibility,
} from "./api";
import { field, StatusLine, type Shell } from "./parts";

/** The first step for someone who has no public name yet. */
export function nameForm(shell: Shell, done: () => void): HTMLElement {
  const status = new StatusLine(shell);
  const name = h("input", {
    name: "public-name",
    required: true,
    minlength: 3,
    maxlength: 20,
    pattern: "[a-z0-9][a-z0-9_\\-]*",
    autocomplete: "off",
    autocapitalize: "none",
    spellcheck: "false",
  });
  const save = submit(t("library.name.save"), "library-save-name");
  return form(
    () =>
      void status.run(save, async () => {
        await setUsername(name.value.trim());
        done();
      }),
    h("h3", {}, t("library.name.title")),
    h("p", {}, t("library.name.why")),
    field(t("library.name"), name, t("library.name.rule")),
    status.el,
    h("div", { class: "library-actions" }, save),
  );
}

const submit = (label: string, action: string) =>
  h("button", { class: "btn btn-primary", "data-action": action }, label);

function form(onsubmit: () => void, ...children: (Node | null)[]): HTMLElement {
  const el = h("form", { class: "library-form" }, ...children);
  el.addEventListener("submit", (e) => {
    e.preventDefault();
    onsubmit();
  });
  return el;
}

interface Listing {
  title: string;
  description: string;
  tags: string[];
  visibility: Visibility;
  license: string;
}

const tagList = (text: string) =>
  text
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

/** Title, description, tags, visibility and license. */
function listingFields(v: Listing, choices: Visibility[]) {
  const title = h("input", { name: "script-title", required: true, minlength: 3, maxlength: 80 });
  title.value = v.title;
  const description = h("textarea", { name: "script-description", rows: 4, maxlength: 2000 });
  description.value = v.description;
  const tags = h("input", { name: "script-tags", value: v.tags.join(", ") });
  const license = h(
    "select",
    { name: "script-license" },
    ...LICENSES.map((l) => h("option", { value: l, selected: l === v.license }, l)),
  );
  const forOpen = h(
    "div",
    {},
    field(t("library.f.license"), license),
    h("p", { class: "muted" }, t("library.openForever")),
  );
  const forClosed = h("p", { class: "muted" }, t("library.reviewNote"));
  const radios = choices.map((c) => {
    const input = h("input", { type: "radio", name: "script-visibility", value: c });
    input.checked = c === v.visibility;
    input.addEventListener("change", () => sync());
    return input;
  });
  const visibility = () => (radios.find((r) => r.checked)?.value ?? v.visibility) as Visibility;
  const sync = () => {
    forOpen.hidden = visibility() !== "open";
    forClosed.hidden = !forOpen.hidden;
  };
  sync();
  const option = (input: HTMLInputElement, c: Visibility) =>
    h(
      "label",
      { class: "library-choice" },
      input,
      h(
        "span",
        {},
        h("strong", {}, t(`library.vis.${c}`)),
        h("small", { class: "muted" }, t(`library.vis.${c}.note`)),
      ),
    );
  return {
    title,
    nodes: [
      field(t("library.f.title"), title),
      field(t("library.f.description"), description, t("library.f.description.hint")),
      field(t("library.f.tags"), tags),
      h(
        "fieldset",
        {},
        h("legend", {}, t("library.f.visibility")),
        ...radios.map((r, i) => option(r, choices[i]!)),
        forOpen,
        forClosed,
      ),
    ],
    read: (): Listing => ({
      title: title.value.trim(),
      description: description.value.trim(),
      tags: tagList(tags.value),
      visibility: visibility(),
      license: license.value,
    }),
  };
}

const ALL: Visibility[] = ["open", "protected", "invite-only"];

/** An open script stays open here; closing it takes a new version. */
const choicesFor = (s: ScriptPage): Visibility[] => {
  if (s.visibility === "open") return ["open"];
  return s.versions.some((v) => v.visibility === "open") ? ["open", "protected"] : ALL;
};

const listingOf = (s: ScriptPage): Listing => ({
  ...s,
  license: LICENSES.includes(s.license) ? s.license : LICENSES[0]!,
});

/** Publishes a file of the project as a new script, or as a new version of `update`. */
export function publishForm(ws: Workspace, shell: Shell, update?: ScriptPage): HTMLElement {
  const files = [...ws.files.keys()].filter((f) => f.endsWith(".glot"));
  if (files.length === 0) return h("p", {}, t("library.publish.needFile"));
  const status = new StatusLine(shell);
  const first = ws.active && files.includes(ws.active) ? ws.active : files[0]!;
  const titleOf = (path: string) => studyTitle(path, ws.files.get(path) ?? "");
  const file = h(
    "select",
    { name: "script-file" },
    ...files.map((f) => h("option", { value: f, selected: f === first }, f)),
  );
  const start: Listing = update
    ? listingOf(update)
    : { title: titleOf(first), description: "", tags: [], visibility: "open", license: "MPL-2.0" };
  const open = update?.versions.some((v) => v.visibility === "open");
  const listing = listingFields(start, open ? ["open", "protected"] : ALL);
  let suggested = start.title;
  file.addEventListener("change", () => {
    if (update || listing.title.value !== suggested) return;
    listing.title.value = suggested = titleOf(file.value);
  });
  const notes = h("input", { name: "script-notes", maxlength: 500 });
  const rights = h("input", { type: "checkbox", name: "script-rights", required: true });
  const go = submit(t("library.publish"), "library-publish-go");
  return form(
    () =>
      void status.run(go, async () => {
        const v = listing.read();
        const body: PublishBody = {
          ...v,
          license: v.visibility === "open" ? v.license : undefined,
          notes: notes.value.trim(),
          rights: rights.checked,
          source: ws.files.get(file.value) ?? "",
        };
        const s = await publish(body, update?.id);
        await shell.openScript(s.owner, s.slug, t("library.published"));
      }),
    h(
      "h3",
      {},
      update ? t("library.publish.version", { title: update.title }) : t("library.publish.title"),
    ),
    field(t("library.f.file"), file),
    ...listing.nodes,
    update ? field(t("library.f.notes"), notes) : null,
    h("label", { class: "check" }, rights, t("library.f.rights")),
    status.el,
    h("div", { class: "library-actions" }, go),
  );
}

export function editForm(s: ScriptPage, shell: Shell, done: () => void): HTMLElement {
  const status = new StatusLine(shell);
  const listing = listingFields(listingOf(s), choicesFor(s));
  const save = submit(t("library.save"), "library-save");
  return form(
    () =>
      void status.run(save, async () => {
        const v = listing.read();
        const opens = v.visibility === "open" && s.visibility !== "open";
        // The form says that opening cannot be undone, next to the choice.
        await edit(s.id, { ...v, license: opens ? v.license : undefined, confirm: opens });
        done();
      }),
    h("h3", {}, t("library.edit.title", { title: s.title })),
    ...listing.nodes,
    status.el,
    h("div", { class: "library-actions" }, save),
  );
}
