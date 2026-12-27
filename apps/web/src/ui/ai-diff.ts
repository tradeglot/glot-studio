// Diff card for one AI edit proposal: Accept / Reject per hunk (design §4.6.4). Nothing is
// applied until every hunk is decided; the accepted hunks are then applied as one undoable edit.
// Where the editor is view only (`canAccept` false, a phone) the diff still shows, Accept is
// hidden (`styles/phone.css`) and refused, and a note says to open the project on a computer.
import { applyHunks, lineDiff, type Hunk } from "../ai/diff";
import type { ProposedEdit } from "../ai/tools";
import { t } from "../i18n";
import { explainCard } from "./ai-explain";
import { h } from "./dom";

export type DiffOutcome =
  | {
      kind: "applied";
      path: string;
      text: string;
      accepted: number;
      total: number;
      created: boolean;
    }
  | { kind: "rejected"; path: string }
  | { kind: "stale"; path: string };

export function diffCard(
  edit: ProposedEdit,
  current: () => string | undefined,
  done: (o: DiffOutcome) => void,
  canAccept: () => boolean = () => true,
): HTMLElement {
  const hunks: Hunk[] = edit.created
    ? [{ oldStart: 0, oldLines: [], newLines: edit.after.split("\n") }]
    : lineDiff(edit.before, edit.after);
  const choice = new Map<number, boolean>();
  const status = h("p", { class: "ai-diff-status muted" });
  const card = h(
    "div",
    { class: "ai-diff", "data-path": edit.path },
    h(
      "div",
      { class: "ai-diff-head" },
      h("b", {}, edit.path),
      edit.created ? h("span", { class: "ai-diff-new" }, t("ai.diff.newFile")) : null,
      edit.summary ? h("span", { class: "muted" }, edit.summary) : null,
    ),
  );
  if (edit.errors?.length) {
    const first = edit.errors[0]!;
    const text = t("ai.diff.hasErrors", { count: edit.errors.length, first });
    card.append(h("p", { class: "ai-diff-errors" }, text));
  }
  const buttons: HTMLButtonElement[] = [];
  const finish = () => {
    if (choice.size < hunks.length) return;
    buttons.forEach((b) => (b.disabled = true));
    if (current() !== (edit.created ? undefined : edit.before)) {
      status.textContent = t("ai.diff.stale");
      return done({ kind: "stale", path: edit.path });
    }
    const chosen = new Set([...choice].filter(([, v]) => v).map(([k]) => k));
    if (chosen.size === 0) {
      status.textContent = t("ai.diff.rejected");
      return done({ kind: "rejected", path: edit.path });
    }
    status.textContent = edit.created
      ? t("ai.diff.created", { file: edit.path })
      : t("ai.diff.applied", { accepted: chosen.size, total: hunks.length });
    done({
      kind: "applied",
      path: edit.path,
      text: edit.created ? edit.after : applyHunks(edit.before, hunks, chosen),
      accepted: chosen.size,
      total: hunks.length,
      created: edit.created === true,
    });
  };
  const decide = (i: number, accept: boolean, row: HTMLElement) => {
    if (accept && !canAccept()) return;
    choice.set(i, accept);
    row.dataset.decision = accept ? "accepted" : "rejected";
    finish();
  };
  hunks.forEach((hk, i) => {
    const row = h("div", { class: "ai-hunk" });
    const pre = h("pre", { class: "ai-hunk-lines" });
    pre.append(
      h(
        "span",
        { class: "ai-hunk-at muted" },
        `@@ ${t("ai.diff.line", { line: hk.oldStart + 1 })}\n`,
      ),
      ...hk.oldLines.map((l) => h("span", { class: "del" }, `- ${l}\n`)),
      ...hk.newLines.map((l) => h("span", { class: "add" }, `+ ${l}\n`)),
    );
    const accept = h(
      "button",
      { class: "btn btn-small btn-primary", "data-action": "accept-hunk" },
      t("ai.diff.accept"),
    );
    const reject = h(
      "button",
      { class: "btn btn-small", "data-action": "reject-hunk" },
      t("ai.diff.reject"),
    );
    accept.addEventListener("click", () => decide(i, true, row));
    reject.addEventListener("click", () => decide(i, false, row));
    buttons.push(accept, reject);
    row.append(pre, h("div", { class: "ai-hunk-actions" }, accept, reject));
    card.append(row);
  });
  if (hunks.length > 1) {
    const all = (v: boolean) => () => {
      if (v && !canAccept()) return;
      hunks.forEach((_, i) => choice.has(i) || choice.set(i, v));
      card.querySelectorAll<HTMLElement>(".ai-hunk").forEach((r, i) => {
        r.dataset.decision ??= choice.get(i) ? "accepted" : "rejected";
      });
      finish();
    };
    const acceptAll = h(
      "button",
      { class: "btn btn-small", "data-action": "accept-all", onclick: all(true) },
      t("ai.diff.acceptAll"),
    );
    const rejectAll = h(
      "button",
      { class: "btn btn-small", onclick: all(false) },
      t("ai.diff.rejectAll"),
    );
    buttons.push(acceptAll, rejectAll);
    card.append(h("div", { class: "ai-hunk-actions" }, acceptAll, rejectAll));
  }
  // Just above the last buttons: new code is long, and the drawer shows its end.
  if (edit.explained?.lines.length)
    [...card.querySelectorAll(".ai-hunk-actions")].at(-1)?.before(explainCard(edit.explained));
  if (hunks.length === 0) status.textContent = t("ai.diff.empty");
  else card.append(h("p", { class: "ai-diff-phone" }, t("ai.diff.phoneNote")));
  card.append(status);
  return card;
}
