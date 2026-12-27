// A shared script's page: what it is, its code when open, inputs and "Add to chart" when hidden,
// versions, the author's tools and "Report".
import { t } from "../i18n";
import { hostedPath } from "../run/hosted";
import type { ChartPanel } from "../ui/chart-panel";
import { h } from "../ui/dom";
import { copyPath } from "../workspace/share";
import type { Workspace } from "../workspace/workspace";
import { countUse, getSource, report, REPORT_KINDS, type ScriptPage } from "./api";
import { runForm } from "./inputs";
import { ownerTools } from "./manage";
import type { ToChart } from "./saved";
import {
  button,
  date,
  field,
  kindName,
  linkButton,
  StatusLine,
  visibilityBadge,
  type Shell,
} from "./parts";

export interface PageDeps {
  ws: Workspace;
  chart: ChartPanel;
  /** Brings the chart into view, and the report of this script's next run. */
  watch: (path: string) => void;
  /** Puts a script of the project on the chart (`saved.ts`). */
  toChart: ToChart;
  /** Shows a script of the project in the editor. */
  openCode: (path: string) => void;
}

export function scriptPage(s: ScriptPage, shell: Shell, deps: PageDeps, note = ""): HTMLElement {
  const status = new StatusLine(shell);
  status.say(note);
  const active = s.status === "active";
  const readable = active && (s.visibility === "open" || s.mine);
  const code = h("pre", { class: "library-code", tabindex: 0, hidden: true });
  code.setAttribute("aria-label", t("library.code"));
  return h(
    "article",
    { class: "library-page", "data-script": `${s.owner}/${s.slug}` },
    head(s),
    status.el,
    s.description ? h("p", { class: "library-description" }, s.description) : null,
    active && s.visibility !== "open" ? h("p", { class: "muted" }, t("library.hiddenCode")) : null,
    active && s.visibility !== "open" ? chartTools(s, shell, deps, status) : null,
    h(
      "div",
      { class: "library-actions" },
      readable ? copyButton(s, shell, deps, status) : null,
      readable ? codeButton(s, code, status) : null,
      active ? linkButton(s, status) : null,
    ),
    code,
    s.mine ? ownerTools(s, shell, status) : null,
    versions(s, code, status),
    h("p", { class: "muted library-risk" }, t("library.risk")),
    s.mine || !active ? null : reportForm(s, status),
  );
}

function head(s: ScriptPage): HTMLElement {
  const facts = [
    t("library.by", { owner: s.owner }),
    kindName(s.kind),
    t("library.version", { version: s.version }),
    t("library.updated", { date: date(s.updatedAt) }),
    t("library.uses", { count: s.uses.toLocaleString("en-US") }),
    s.visibility === "open" ? t("library.license", { license: s.license }) : null,
  ];
  const from = s.forkedFrom;
  return h(
    "header",
    { class: "library-page-head" },
    h(
      "div",
      { class: "library-card-title" },
      h("h3", {}, s.title),
      visibilityBadge(s),
      s.status === "active"
        ? null
        : h("span", { class: "badge badge-off" }, t(`library.status.${s.status}`)),
    ),
    h("p", { class: "muted" }, facts.filter(Boolean).join(" · ")),
    s.statusReason ? h("p", { class: "dialog-error" }, s.statusReason) : null,
    from
      ? h(
          "p",
          { class: "muted" },
          t("library.forkedFrom", { from: `${from.owner}/${from.slug}`, version: from.version }),
        )
      : null,
  );
}

/** Inputs and the chart buttons of a script that runs on the server. */
function chartTools(s: ScriptPage, shell: Shell, deps: PageDeps, status: StatusLine): HTMLElement {
  const { chart } = deps;
  const path = hostedPath(s);
  const on = chart.studies.isPinned(path);
  const form = runForm(s, chart.hosted.get(path));
  const add = button(
    t(on ? "library.update" : "library.add"),
    "library-add",
    () => {
      const values = form.read();
      if (!values) return;
      void status.run(add, async () => {
        await countUse(s.id); // also says now, not on the chart, when signing in is needed
        chart.hosted.set(path, { id: s.id, title: s.title, kind: s.kind, ...values });
        deps.watch(path);
        if (on) chart.refresh(0);
        else chart.studies.pin(path);
        // Beside the chart the page stays, now with "Run again" and "Remove".
        if (shell.isDocked) await shell.openScript(s.owner, s.slug, t("library.addedToChart"));
        else shell.close();
      });
    },
    "btn btn-primary",
  );
  const remove = button(t("library.remove"), "library-remove", () => {
    chart.studies.unpin(path);
    if (shell.isDocked) void shell.openScript(s.owner, s.slug);
    else shell.close();
  });
  return h(
    "div",
    { class: "library-run" },
    form.el,
    h("div", { class: "library-actions" }, add, on ? remove : null),
    h("p", { class: "muted" }, t("library.live")),
  );
}

function copyButton(s: ScriptPage, shell: Shell, { ws }: PageDeps, status: StatusLine) {
  const main = s.visibility === "open" ? "btn btn-primary" : "btn";
  const copy = button(
    t("library.copyIn"),
    "library-copy",
    () =>
      void status.run(copy, async () => {
        const { source } = await getSource(s, { fork: true });
        const path = copyPath(`src/${s.slug}.glot`, new Set(ws.files.keys()));
        await ws.create(path, source);
        void countUse(s.id).catch(() => undefined); // signed out: the copy still works
        shell.close();
      }),
    main,
  );
  return copy;
}

async function showCode(s: ScriptPage, code: HTMLElement, version: number): Promise<void> {
  code.textContent = (await getSource(s, { version })).source;
  code.dataset.version = String(version);
  code.hidden = false;
}

function codeButton(s: ScriptPage, code: HTMLElement, status: StatusLine): HTMLButtonElement {
  const btn = button(t("library.viewCode"), "library-code", () => {
    if (code.hidden) return void status.run(btn, () => showCode(s, code, s.version));
    code.hidden = true;
  });
  new MutationObserver(() => {
    btn.textContent = t(code.hidden ? "library.viewCode" : "library.hideCode");
  }).observe(code, { attributeFilter: ["hidden"] });
  return btn;
}

/** Every version; an open one keeps its code readable after the script was closed. */
function versions(s: ScriptPage, code: HTMLElement, status: StatusLine): HTMLElement | null {
  if (s.versions.length === 0) return null;
  const row = (v: ScriptPage["versions"][number]) => {
    const view = button(
      t("library.viewCode"),
      "library-version-code",
      () =>
        void status.run(view, async () => {
          await showCode(s, code, v.version);
          code.scrollIntoView({ block: "nearest" });
        }),
      "btn btn-small",
    );
    const facts = [t(`library.vis.${v.visibility}`), date(v.publishedAt), v.notes];
    return h(
      "li",
      {},
      h("strong", {}, t("library.version", { version: v.version })),
      h("span", { class: "muted" }, facts.filter(Boolean).join(" · ")),
      v.visibility === "open" || s.mine ? view : null,
    );
  };
  return h(
    "details",
    { class: "library-more" },
    h("summary", {}, `${t("library.versions")} (${s.versions.length.toLocaleString("en-US")})`),
    h("ul", { class: "library-versions" }, ...s.versions.map(row)),
  );
}

function reportForm(s: ScriptPage, status: StatusLine): HTMLElement {
  const why = h(
    "select",
    { name: "report-why" },
    ...REPORT_KINDS.map((k) => h("option", { value: k }, t(`library.report.${k}`))),
  );
  const note = h("textarea", { name: "report-note", rows: 2, maxlength: 1000 });
  const box = h("details", { class: "library-more" });
  const send = button(
    t("library.report.send"),
    "library-report",
    () =>
      void status.run(send, async () => {
        await report(s.id, why.value, note.value.trim());
        box.open = false;
        status.el.scrollIntoView({ block: "nearest" });
        return t("library.report.sent");
      }),
  );
  box.append(
    h("summary", {}, t("library.report")),
    field(t("library.report.why"), why),
    field(t("library.report.note"), note),
    send,
  );
  return box;
}
