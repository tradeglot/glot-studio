// Wires the script library into the Studio: the Library button, Publish in the editor's menu,
// `?script=owner/slug` links, a shared study's settings and the report of a shared strategy.
import { t } from "../i18n";
import type { BacktestView } from "../ui/backtest-view";
import type { ChartPanel } from "../ui/chart-panel";
import type { Collapse } from "../ui/collapse";
import { h } from "../ui/dom";
import { icon, type Layout } from "../ui/layout";
import { isPhone } from "../ui/phone";
import type { RoleSource } from "../ui/trader-rail";
import type { Workspace } from "../workspace/workspace";
import { LibraryDialog, type LibraryPane } from "./dialog";
import { linkedScript } from "./parts";
import type { ToChart } from "./saved";

/** Books on a shelf. */
const BOOKS = "M5 4h4v16H5zM9 4h4v16H9zM14 5l4-1 3 15-4 1z";

export function mountLibrary(deps: {
  layout: Layout;
  ws: Workspace;
  chart: ChartPanel;
  collapse: Collapse;
  backtest: BacktestView;
  roles: RoleSource;
  toChart: ToChart;
  openCode: (path: string) => void;
}): { button: HTMLButtonElement; showSaved: (path: string) => void } {
  const { layout, ws, chart, collapse, backtest, roles, toChart, openCode } = deps;
  // Only a run the person asked for opens the report; the later ones on live bars do not.
  let watched: string | null = null;
  chart.hosted.onReport = (path, report) => {
    if (path !== watched) return;
    watched = null;
    backtest.showShared(report);
    chart.setReport(path, report);
    collapse.openView(backtest.id);
  };
  const watch = (path: string) => {
    watched = path;
    collapse.set("chart", true);
  };
  let shown: LibraryDialog | null = null;
  const button = h(
    "button",
    {
      class: "btn btn-ghost",
      "data-action": "library",
      title: t("library.hint"),
      onclick: () => {
        if (shown?.isDocked) shown.close();
        else void open().openTab("samples");
      },
    },
    icon(BOOKS),
    h("span", {}, t("library.button")),
  );
  const pane: LibraryPane = {
    host: () => (roles.role() === "developer" && !isPhone() ? layout.center : null),
    onOpen(on) {
      layout.center.classList.toggle("has-library", on);
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", String(on));
      if (on) collapse.set("editor", true);
    },
  };
  const open = (): LibraryDialog => {
    shown?.close();
    return (shown = new LibraryDialog({ ws, chart, watch, toChart, openCode }, pane));
  };
  const leave = (): boolean => {
    if (!shown?.isDocked) return false;
    shown.close();
    return true;
  };
  // Asking for the code, a report or another role puts the library away.
  let file = ws.active;
  ws.onChange(() => {
    if (ws.active !== file) leave();
    file = ws.active;
  });
  collapse.onView(leave);
  roles.onChange(() => void leave());
  window.addEventListener("resize", () => isPhone() && leave());

  chart.onShared = (path) => {
    const [owner, slug] = path.slice(path.indexOf(":") + 1).split("/");
    void open().openScript(owner!, slug!);
  };
  layout.editorMore.append(
    h(
      "button",
      {
        class: "btn btn-small",
        "data-action": "library-publish",
        title: t("library.publish.hint"),
        onclick: () => void open().openPublish(),
      },
      t("library.publish"),
    ),
  );
  const linked = linkedScript(location.search);
  if (linked) void open().openScript(linked.owner, linked.slug);
  return { button, showSaved: (path) => void open().showOwn(path) };
}
