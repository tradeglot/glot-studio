// Small pieces the library's views share: buttons, fields, dates, badges and the status line.
import { t } from "../i18n";
import { h } from "../ui/dom";
import type { ScriptPage, ScriptCard } from "./api";
import { AccountError, errorText } from "./api";

/** What a view can do with the dialog around it. */
export interface Shell {
  /** In the page beside the chart: actions on the chart leave the library open. */
  readonly isDocked: boolean;
  /** Replaces the dialog's body; `back` adds a Back button. */
  show(view: Node, back?: () => void): void;
  openScript(owner: string, slug: string, note?: string): Promise<void>;
  openPublish(update?: ScriptPage): Promise<void>;
  openTab(tab: "samples" | "explore" | "own" | "shared"): Promise<void>;
  close(): void;
}

export const button = (
  label: string,
  action: string,
  onclick: () => void,
  cls = "btn",
): HTMLButtonElement =>
  h("button", { type: "button", class: cls, "data-action": action, onclick }, label);

export const field = (label: string, input: HTMLElement, hint?: string): HTMLElement =>
  h(
    "label",
    { class: "field" },
    h("span", {}, label),
    input,
    hint ? h("small", { class: "muted" }, hint) : null,
  );

export const date = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

export const loading = () => h("p", { class: "muted", role: "status" }, t("library.loading"));

export const visibilityBadge = (s: { visibility: ScriptCard["visibility"] }) =>
  h("span", { class: "badge", "data-visibility": s.visibility }, t(`library.vis.${s.visibility}`));

/** The kind in words; a kind this build does not know keeps its own name. */
export function kindName(kind: string): string {
  const known = ["indicator", "strategy", "library", "expert"] as const;
  const k = known.find((x) => x === kind);
  return k ? t(`library.one.${k}`) : kind;
}

/** Opens the page's own sign-in, after closing the library. */
export function signIn(shell: Shell): void {
  shell.close();
  document.querySelector<HTMLElement>('[data-action="sign-in"]')?.click();
}

/** What went wrong, with a Sign in button when that is the fix. */
export function problem(e: unknown, shell: Shell): HTMLElement {
  const out = e instanceof AccountError && e.code === "signed_out";
  return h(
    "div",
    { class: "library-problem", role: "alert" },
    h("p", { class: "dialog-error" }, errorText(e)),
    out
      ? button(t("library.signIn"), "library-sign-in", () => signIn(shell), "btn btn-primary")
      : null,
  );
}

/** One line that says how the last action went. */
export class StatusLine {
  readonly el = h("div", { class: "library-status", role: "status" });
  constructor(private readonly shell: Shell) {}
  say(text: string): void {
    this.el.replaceChildren(text ? h("p", {}, text) : "");
  }
  /** Runs an action with its button off; shows the error when it fails. */
  async run(btn: HTMLButtonElement, action: () => Promise<string | void>): Promise<void> {
    btn.disabled = true;
    this.say("");
    try {
      this.say((await action()) ?? "");
    } catch (e) {
      this.el.replaceChildren(problem(e, this.shell));
    } finally {
      btn.disabled = false;
    }
  }
}

/** A script's address in the Studio, for sharing. */
export const scriptUrl = (s: { owner: string; slug: string }) =>
  `${location.origin}${location.pathname}?script=${s.owner}/${s.slug}`;

/** `?script=owner/slug` of a link, or null. */
export function linkedScript(search: string): { owner: string; slug: string } | null {
  const m = /^([a-z0-9_-]{3,20})\/([a-z0-9-]{1,60})$/.exec(
    new URLSearchParams(search).get("script") ?? "",
  );
  return m ? { owner: m[1]!, slug: m[2]! } : null;
}

export function linkButton(s: ScriptCard, status: StatusLine): HTMLButtonElement {
  return button(t("library.link"), "library-link", () => {
    const url = scriptUrl(s);
    navigator.clipboard.writeText(url).then(
      () => status.say(t("library.linkCopied")),
      () => status.say(t("library.linkManual", { url })),
    );
  });
}
