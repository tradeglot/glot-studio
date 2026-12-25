// The open file's name in the script bar: press it to rename the file in place. Enter or a click
// elsewhere keeps the new name, Esc the old one. Without a folder in the new name the file stays
// in its folder, and without an ending it keeps its ending.
import { t } from "../i18n";
import { nameTaken, normalize, type Workspace } from "../workspace/workspace";
import { h } from "./dom";
import { icon } from "./layout";

export const PENCIL = "M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19zM14.5 6.5l3 3";

/** File endings a project can hold. */
const ENDING = /\.(glot|csv|json|md|txt|toml)$/i;

/** The path that typing `name` gives a file now at `path`, or why it cannot be used. */
export function renamedPath(
  path: string,
  name: string,
  files: Iterable<string>,
): { path: string } | { problem: string } {
  const typed = name.trim();
  if (/[<>:"|?*\\\p{Cc}]/u.test(typed)) return { problem: t("script.badChars") };
  const ending = /\.[^./]+$/.exec(path)?.[0] ?? "";
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
  const full = ENDING.test(typed) || !typed || typed.endsWith("/") ? typed : typed + ending;
  const next = normalize(full.includes("/") ? full : folder + full);
  // A name of only an ending (".glot") is a hidden file the project would not run.
  if (!typed || !next || !ENDING.test(next) || /(^|\/)\.[^/]*$/.test(next))
    return { problem: t("newFile.badExt") };
  if (nameTaken(files, next, path)) return { problem: t("newFile.exists", { path: next }) };
  return { path: next };
}

export class ScriptName {
  readonly el = h("div", { class: "script-name" });
  private readonly text = h("span", { class: "script-name-text" });
  private readonly button = h(
    "button",
    { type: "button", class: "script-name-button", "data-action": "rename-file" },
    this.text,
    icon(PENCIL),
  );
  private readonly input = h("input", {
    class: "script-name-input",
    name: "script-name",
    spellcheck: "false",
    autocomplete: "off",
    "aria-label": t("script.name"),
    hidden: true,
  });
  private readonly problem = h("span", { class: "script-name-problem", role: "alert" });
  private path: string | null = null;

  constructor(
    private readonly ws: Workspace,
    private readonly readOnly: boolean,
    private readonly onError: (message: string) => void,
  ) {
    this.el.append(this.button, this.input, this.problem);
    this.button.addEventListener("click", () => this.edit());
    this.input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "Enter") void this.keep(true);
      else if (e.key === "Escape") this.close(true);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    this.input.addEventListener("input", () => this.check());
    this.input.addEventListener("blur", () => void this.keep(false));
    ws.onChange(() => this.render());
    this.render();
  }

  /** Opens the field with the name selected, without its ending. */
  edit(): void {
    const path = this.ws.active;
    if (!path || this.readOnly) return;
    this.path = path;
    const name = path.split("/").pop()!;
    this.input.value = name;
    this.input.hidden = false;
    this.button.hidden = true;
    this.input.focus();
    const dot = name.lastIndexOf(".");
    this.input.setSelectionRange(0, dot > 0 ? dot : name.length);
  }

  private check(): string | null {
    const r = renamedPath(this.path!, this.input.value, this.ws.files.keys());
    this.problem.textContent = "problem" in r ? r.problem : "";
    this.input.setAttribute("aria-invalid", String("problem" in r));
    return "path" in r ? r.path : null;
  }

  /** Renames; with a name that cannot be used, Enter keeps the field open and leaving it gives up. */
  private async keep(entered: boolean): Promise<void> {
    const from = this.path;
    if (!from) return;
    const to = this.check();
    if (!to) return entered ? undefined : this.close(false);
    this.close(entered);
    try {
      if (to !== from) await this.ws.rename(from, to);
    } catch (e) {
      this.onError(e instanceof Error ? e.message : String(e));
    }
  }

  private close(focus: boolean): void {
    this.path = null;
    this.input.hidden = true;
    this.button.hidden = false;
    this.problem.textContent = "";
    this.input.removeAttribute("aria-invalid");
    if (focus) this.button.focus();
  }

  private render(): void {
    const path = this.ws.active;
    if (this.path && this.path !== path) this.close(false);
    this.el.hidden = !path;
    this.text.textContent = path?.split("/").pop() ?? "";
    this.button.disabled = this.readOnly;
    this.button.title = path ? (this.readOnly ? path : `${t("script.renameHint")}: ${path}`) : "";
  }
}
