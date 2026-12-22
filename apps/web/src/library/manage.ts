// The author's tools on a script's page: new version, edit, invited people, withdraw and restore.
import { t } from "../i18n";
import { h } from "../ui/dom";
import { invite, invites, uninvite, withdraw, type Invite, type ScriptPage } from "./api";
import { editForm } from "./publish";
import { button, date, field, loading, problem, StatusLine, type Shell } from "./parts";

const KEPT_DAYS = 90;

export function ownerTools(s: ScriptPage, shell: Shell, status: StatusLine): HTMLElement | null {
  if (s.status === "disabled") return null;
  const reload = (note?: string) => shell.openScript(s.owner, s.slug, note);
  if (s.status === "withdrawn") {
    const back = button(
      t("library.restore"),
      "library-restore",
      () =>
        void status.run(back, async () => {
          await withdraw(s.id, true);
          await reload();
        }),
      "btn btn-primary",
    );
    return h(
      "div",
      { class: "library-owner" },
      h("p", {}, t("library.withdraw.note", { days: KEPT_DAYS })),
      back,
    );
  }
  return h(
    "div",
    { class: "library-owner" },
    h(
      "div",
      { class: "library-actions" },
      button(t("library.newVersion"), "library-new-version", () => void shell.openPublish(s)),
      button(t("library.edit"), "library-edit", () =>
        shell.show(
          editForm(s, shell, () => void reload(t("library.saved"))),
          () => void reload(),
        ),
      ),
    ),
    s.visibility === "invite-only" ? inviteList(s, shell) : null,
    withdrawBox(s, status, reload),
  );
}

function withdrawBox(s: ScriptPage, status: StatusLine, reload: () => Promise<void>): HTMLElement {
  const go = button(
    t("library.withdraw.confirm"),
    "library-withdraw",
    () =>
      void status.run(go, async () => {
        await withdraw(s.id);
        await reload();
      }),
  );
  return h(
    "details",
    { class: "library-more" },
    h("summary", {}, t("library.withdraw")),
    h("p", { class: "muted" }, t("library.withdraw.note", { days: KEPT_DAYS })),
    go,
  );
}

/** Who may use an invite-only script; removing someone stops their next run. */
function inviteList(s: ScriptPage, shell: Shell): HTMLElement {
  const status = new StatusLine(shell);
  const list = h("ul", { class: "library-invites" }, loading());
  const who = h("input", { name: "invite-who", autocomplete: "off", required: true });
  const until = h("input", { name: "invite-until", type: "date" });
  const draw = (all: Invite[]) => {
    if (all.length === 0)
      return list.replaceChildren(h("li", { class: "muted" }, t("library.invites.none")));
    list.replaceChildren(...all.map(row));
  };
  const row = (i: Invite) => {
    const facts = [
      i.expiresAt
        ? t("library.invites.expires", { date: date(i.expiresAt) })
        : t("library.invites.forever"),
      i.lastRunAt
        ? t("library.invites.lastRun", { date: date(i.lastRunAt) })
        : t("library.invites.unused"),
    ];
    const label = t("library.invites.remove", { who: i.who });
    const remove = h(
      "button",
      { type: "button", class: "btn btn-small", "aria-label": label },
      "×",
    );
    remove.title = label;
    remove.addEventListener(
      "click",
      () => void status.run(remove, async () => draw((await uninvite(s.id, i.id)).invites)),
    );
    return h(
      "li",
      {},
      h("strong", {}, i.who),
      h("span", { class: "muted" }, facts.join(" · ")),
      remove,
    );
  };
  const add = h(
    "button",
    { class: "btn", "data-action": "library-invite" },
    t("library.invites.add"),
  );
  const form = h(
    "form",
    { class: "library-invite-form" },
    field(t("library.invites.who"), who),
    field(t("library.invites.until"), until),
    add,
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void status.run(add, async () => {
      // The last day counts in full, in the author's own time zone.
      const end = until.value ? new Date(`${until.value}T23:59:59`).getTime() : null;
      draw((await invite(s.id, who.value.trim(), end)).invites);
      who.value = "";
    });
  });
  invites(s.id).then(
    (r) => draw(r.invites),
    (e: unknown) => list.replaceChildren(problem(e, shell)),
  );
  return h(
    "section",
    {},
    h("h4", {}, t("library.invites")),
    h("p", { class: "muted" }, t("library.invites.note")),
    form,
    status.el,
    list,
  );
}
