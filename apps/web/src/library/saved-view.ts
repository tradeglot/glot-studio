// "My scripts", first part: the Glot files of this project, among them code saved from the
// assistant's chat, each with Add to chart and Open code. Works signed out.
import { t } from "../i18n";
import { h } from "../ui/dom";
import { programKind } from "../workspace/outline";
import type { PageDeps } from "./page";
import { button, kindName, StatusLine, type Shell } from "./parts";
import { scriptTitle } from "./saved";

/** `at`: the file to bring into view (the one just saved). */
export function savedView(shell: Shell, deps: PageDeps, at?: string): HTMLElement {
  const { ws } = deps;
  const status = new StatusLine(shell);
  const paths = [...ws.files.keys()].filter((p) => p.endsWith(".glot"));
  const rows = paths.map((p) => row(p, shell, deps, status, p === at));
  return h(
    "section",
    { class: "library-saved" },
    h("h3", {}, t("saved.title")),
    status.el,
    rows.length
      ? h("ul", { class: "library-list library-samples" }, ...rows)
      : h("p", { class: "muted" }, t("saved.none")),
  );
}

function row(
  path: string,
  shell: Shell,
  { ws, chart, toChart, openCode }: PageDeps,
  status: StatusLine,
  current: boolean,
): HTMLElement {
  const source = ws.files.get(path) ?? "";
  const kind = programKind(source);
  const on = chart.studies.isPinned(path);
  const add = button(
    t(on ? "library.remove" : "library.add"),
    on ? "saved-remove" : "saved-add",
    () => {
      if (on) {
        chart.studies.unpin(path);
        return void shell.openTab("own");
      }
      void status.run(add, async () => {
        // Beside the chart the library stays; over it, it would hide what was asked for.
        if (!shell.isDocked) shell.close();
        await toChart(path);
        if (shell.isDocked) await shell.openTab("own");
      });
    },
    "btn btn-small",
  );
  const open = button(
    t("library.samples.open"),
    "saved-open",
    () => {
      openCode(path);
      shell.close();
    },
    "btn btn-small",
  );
  return h(
    "li",
    { class: "library-sample", "data-path": path, "aria-current": current ? "true" : undefined },
    h(
      "div",
      { class: "library-sample-main" },
      h("strong", {}, scriptTitle(path, source)),
      h("span", { class: "muted" }, `${kindName(kind)} · ${path}`),
    ),
    h("div", { class: "library-sample-actions" }, kind === "library" ? null : add, open),
  );
}
