// GitHub sync dialog (header button): the user's own fine-grained token (encrypted in this browser
// like AI keys), one repository and branch per project, then Pull, Push (one commit) and a choice
// per conflict. Requests go from the browser to api.github.com only; nothing passes TradeGlot.
import { forgetKey, loadKey, saveKey } from "../ai/keystore";
import { GitHubError, GitHubRepo } from "../git/github";
import { pull, push, resolve, type SyncProject } from "../git/run";
import { localIds, loadLink, parseRepo, planPush, saveLink, type SyncLink } from "../git/sync";
import { t } from "../i18n";
import type { CodeEditor } from "../editor/editor";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";

const TOKEN = "github";

/** The open project as sync sees it: edits to open files go through the editor (undoable). */
export function syncProject(ws: Workspace, editor: CodeEditor): SyncProject {
  return {
    files: ws.files,
    write: async (path, text) => {
      if (ws.files.has(path)) editor.setContent(path, text);
      else await ws.create(path, text, false);
    },
    remove: (path) => ws.remove(path),
  };
}
export const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new";

function errorText(e: unknown): string {
  if (!(e instanceof GitHubError)) return e instanceof Error ? e.message : String(e);
  if (e.status === 401) return t("git.error.token");
  if (e.message === "behind") return t("git.error.behind");
  if (e.message === "conflicts") return t("git.error.conflicts");
  if (e.status === 403 || e.status === 404) return t("git.error.access");
  return t("git.error.other", { message: e.message });
}

export class GitDialog {
  private readonly body = h("div", { class: "git-body" });
  private readonly status = h("p", { class: "muted git-status", role: "status" });
  private readonly dialog: HTMLDialogElement;

  constructor(
    private readonly project: string,
    private readonly p: SyncProject,
  ) {
    this.dialog = h(
      "dialog",
      { class: "dialog git", "aria-labelledby": "git-title" },
      h(
        "form",
        { method: "dialog" },
        h("h2", { id: "git-title" }, t("git.title")),
        this.body,
        this.status,
        h(
          "div",
          { class: "dialog-actions" },
          h("button", { class: "btn", value: "close" }, t("common.close")),
        ),
      ),
    );
    this.dialog.addEventListener("close", () => this.dialog.remove());
  }

  async open(): Promise<void> {
    document.body.append(this.dialog);
    this.dialog.showModal();
    await this.render();
  }

  private say(text: string, error = false): void {
    this.status.textContent = text;
    this.status.classList.toggle("dialog-error", error);
  }

  private async busy(work: () => Promise<void>): Promise<void> {
    this.say(t("git.working"));
    try {
      await work();
    } catch (e) {
      this.say(errorText(e), true);
    }
  }

  private async render(): Promise<void> {
    clear(this.body);
    const token = await loadKey(TOKEN);
    const link = loadLink(this.project);
    if (!token) return this.askToken();
    if (!link) return this.askRepo(token);
    await this.linked(token, link);
  }

  private askToken(): void {
    const field = h("input", {
      type: "password",
      name: "git-token",
      autocomplete: "off",
      placeholder: "github_pat_…",
      "aria-label": t("git.token"),
    });
    const save = async () => {
      if (!field.value.trim()) return;
      await saveKey(TOKEN, field.value.trim());
      this.say("");
      await this.render();
    };
    this.body.append(
      h("p", {}, t("git.intro")),
      h(
        "p",
        { class: "muted" },
        t("git.tokenHelp"),
        " ",
        h(
          "a",
          { href: TOKEN_URL, target: "_blank", rel: "noopener noreferrer" },
          t("git.tokenLink"),
        ),
      ),
      h("label", { class: "field" }, h("span", {}, t("git.token")), field),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-primary",
          "data-action": "git-save-token",
          onclick: () => void save(),
        },
        t("git.saveToken"),
      ),
    );
  }

  private askRepo(token: string): void {
    const repo = h("input", {
      name: "git-repo",
      placeholder: "owner/repository",
      spellcheck: "false",
    });
    const branch = h("input", {
      name: "git-branch",
      placeholder: t("git.branchDefault"),
      spellcheck: "false",
    });
    const connect = () =>
      this.busy(async () => {
        const r = parseRepo(repo.value);
        if (!r) throw new Error(t("git.badRepo"));
        const gh = new GitHubRepo(token, r.owner, r.name);
        const b = branch.value.trim() || (await gh.defaultBranch());
        const first: SyncLink = { ...r, branch: b, commit: null, base: {} };
        await this.afterPull(await pull(gh, first, this.p));
      });
    this.body.append(
      h("p", {}, t("git.repoIntro")),
      h("label", { class: "field" }, h("span", {}, t("git.repo")), repo),
      h("label", { class: "field" }, h("span", {}, t("git.branch")), branch),
      h(
        "div",
        { class: "git-row" },
        h(
          "button",
          {
            type: "button",
            class: "btn btn-primary",
            "data-action": "git-connect",
            onclick: () => void connect(),
          },
          t("git.connect"),
        ),
        this.forgetButton(),
      ),
    );
  }

  private async afterPull(r: Awaited<ReturnType<typeof pull>>): Promise<void> {
    saveLink(this.project, r.link);
    await this.render();
    this.say(
      t("git.pulled", {
        taken: String(r.taken.length),
        removed: String(r.removed.length),
        conflicts: String(r.conflicts.length),
      }),
    );
  }

  private forgetButton(): HTMLElement {
    return h(
      "button",
      {
        type: "button",
        class: "btn btn-ghost btn-small",
        onclick: () => {
          forgetKey(TOKEN);
          void this.render();
        },
      },
      t("git.forgetToken"),
    );
  }

  private async linked(token: string, link: SyncLink): Promise<void> {
    const gh = new GitHubRepo(token, link.owner, link.name);
    const changes = planPush(this.p.files, await localIds(this.p.files), link.base);
    const pending = Object.keys(link.pending ?? {});
    const message = h("input", { name: "git-message", value: t("git.defaultMessage") });
    const doPull = () => this.busy(async () => this.afterPull(await pull(gh, link, this.p)));
    const doPush = () =>
      this.busy(async () => {
        const r = await push(gh, link, this.p, message.value.trim() || t("git.defaultMessage"));
        saveLink(this.project, r.link);
        await this.render();
        this.say(t("git.pushed", { count: String(r.pushed) }));
      });
    const pick = (path: string, side: "mine" | "theirs") =>
      this.busy(async () => {
        saveLink(this.project, await resolve(gh, link, this.p, path, side));
        await this.render();
        this.say("");
      });
    const repoUrl = `https://github.com/${link.owner}/${link.name}/tree/${encodeURIComponent(link.branch)}`;
    this.body.append(
      h(
        "p",
        {},
        h(
          "a",
          { href: repoUrl, target: "_blank", rel: "noopener noreferrer" },
          `${link.owner}/${link.name}`,
        ),
        ` · ${link.branch}`,
      ),
      pending.length
        ? h(
            "div",
            { class: "git-conflicts" },
            h(
              "p",
              { class: "dialog-error" },
              t("git.conflicts", { count: String(pending.length) }),
            ),
            ...pending.map((path) =>
              h(
                "div",
                { class: "git-row", "data-conflict": path },
                h("span", { class: "mono" }, path),
                h(
                  "button",
                  {
                    type: "button",
                    class: "btn btn-small",
                    onclick: () => void pick(path, "mine"),
                  },
                  t("git.keepMine"),
                ),
                h(
                  "button",
                  {
                    type: "button",
                    class: "btn btn-small",
                    onclick: () => void pick(path, "theirs"),
                  },
                  t("git.takeTheirs"),
                ),
              ),
            ),
          )
        : "",
      h(
        "p",
        { class: "muted" },
        changes.length ? t("git.changes", { count: String(changes.length) }) : t("git.clean"),
      ),
      h(
        "ul",
        { class: "git-changes" },
        ...changes.map((c) =>
          h(
            "li",
            { class: "mono" },
            `${c.content === null ? "D" : c.path in link.base ? "M" : "A"} ${c.path}`,
          ),
        ),
      ),
      h("label", { class: "field" }, h("span", {}, t("git.message")), message),
      h(
        "div",
        { class: "git-row" },
        h(
          "button",
          { type: "button", class: "btn", "data-action": "git-pull", onclick: () => void doPull() },
          t("git.pull"),
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-primary",
            "data-action": "git-push",
            disabled: !changes.length || pending.length > 0,
            onclick: () => void doPush(),
          },
          t("git.push"),
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-ghost btn-small",
            onclick: () => {
              saveLink(this.project, null);
              void this.render();
            },
          },
          t("git.disconnect"),
        ),
        this.forgetButton(),
      ),
    );
  }
}
