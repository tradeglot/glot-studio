// Wires the script library into the Studio: the header's Library button, Publish beside Export,
// `?script=owner/slug` links, a shared study's settings and the report of a shared strategy.
import { t } from "../i18n";
import type { BacktestView } from "../ui/backtest-view";
import type { ChartPanel } from "../ui/chart-panel";
import type { Collapse } from "../ui/collapse";
import { h } from "../ui/dom";
import type { Layout } from "../ui/layout";
import type { Workspace } from "../workspace/workspace";
import { LibraryDialog } from "./dialog";
import { linkedScript } from "./parts";

export function mountLibrary(deps: {
  layout: Layout;
  ws: Workspace;
  chart: ChartPanel;
  collapse: Collapse;
  backtest: BacktestView;
}): void {
  const { layout, ws, chart, collapse, backtest } = deps;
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
  const open = () => new LibraryDialog({ ws, chart, watch });
  chart.onShared = (path) => {
    const [owner, slug] = path.slice(path.indexOf(":") + 1).split("/");
    void open().openScript(owner!, slug!);
  };
  layout.headerActions.prepend(
    h(
      "button",
      {
        class: "btn btn-ghost",
        "data-action": "library",
        title: t("library.hint"),
        onclick: () => void open().openTab("explore"),
      },
      t("library.button"),
    ),
  );
  layout.editorActions.append(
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
}
