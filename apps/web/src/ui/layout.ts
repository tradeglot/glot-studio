// The workspace layout: header, activity bar,
// explorer, editor, bottom panel, status bar. Later parts add the chart panel and AI drawer.
import { desktop } from "../desktop/bridge";
import { t } from "../i18n";
import { h } from "./dom";

export interface Layout {
  root: HTMLElement;
  /** Menu of the header (`fold-menu.ts`). */
  headerActions: HTMLElement;
  /** Developer role: the few header buttons that stay out of the Menu. */
  headerMain: HTMLElement;
  /** Sign in or the person's name; stays in the bar in every role. */
  headerAccount: HTMLElement;
  /** Role switch and mode label (`roles.ts`). */
  roles: HTMLElement;
  explorer: HTMLElement;
  tabs: HTMLElement;
  editorActions: HTMLElement;
  /** Import, export, package and publish, folded behind "More". */
  editorMore: HTMLElement;
  chart: HTMLElement;
  editor: HTMLElement;
  editorEmpty: HTMLElement;
  /** Editor tab row plus its full screen and collapse buttons. */
  editorBar: HTMLElement;
  /** Under the tabs: the script's name, then Run, Add to chart, Backtest and More. */
  scriptBar: HTMLElement;
  panelTabs: HTMLElement;
  /** Panel tab row plus its collapse button. */
  panelBar: HTMLElement;
  panelBody: HTMLElement;
  activity: HTMLElement;
  workbench: HTMLElement;
  center: HTMLElement;
  status: HTMLElement;
  banner: HTMLElement;
}

export function buildLayout(): Layout {
  const headerActions = h("div", { class: "header-actions" });
  const headerMain = h("div", { class: "header-main" });
  const headerAccount = h("div", { class: "header-account" });
  const roles = h("div", { class: "header-roles" });
  const header = h(
    "header",
    { class: "header" },
    h(
      "a",
      { class: "brand", href: "./", "aria-label": t("app.name") },
      h("img", { src: "brand/mark.svg", width: 28, height: 28, alt: "" }),
      h("span", { class: "wordmark" }, h("b", {}, "Glot"), " Studio"),
    ),
    h(
      "span",
      { class: "badge", title: t(desktop() ? "desktop.betaNote" : "app.status.betaNote") },
      t("app.status.beta"),
    ),
    roles,
    headerMain,
    headerAccount,
    headerActions,
  );
  // Toggles for the explorer, editor, bottom panel and chart are added by `collapse.ts`;
  // drag handles between the areas by `resize.ts`.
  const activity = h("nav", { class: "activity", "aria-label": t("layout.rail") });
  const explorer = h("aside", { class: "explorer", "aria-label": t("explorer.title") });
  const tabs = h("div", { class: "tabs", role: "tablist" });
  const editorMore = h("div", { class: "editor-more" });
  const editorActions = h("div", { class: "editor-actions" }, editorMore);
  const editor = h("div", { class: "editor-host" });
  const editorEmpty = h("div", { class: "editor-empty" }, t("editor.empty"));
  const chart = h("aside", { class: "chart-panel", "aria-label": t("chart.title") });
  const panelTabs = h("div", { class: "panel-tabs", role: "tablist" });
  const panelBody = h("div", { class: "panel-body" });
  const panelBar = h("div", { class: "panel-bar" }, panelTabs);
  const editorBar = h("div", { class: "editor-bar" }, tabs);
  const scriptBar = h("div", { class: "script-bar" }, editorActions);
  const status = h("footer", { class: "statusbar" });
  const banner = h("div", { class: "banner", role: "alert", hidden: true });
  const center = h(
    "main",
    { class: "center" },
    h("section", { class: "editor-area" }, editorBar, scriptBar, editor, editorEmpty),
    h("section", { class: "panel" }, panelBar, panelBody),
  );
  const workbench = h("div", { class: "workbench" }, activity, explorer, center, chart);
  const root = h("div", { class: "studio" }, header, banner, workbench, status);
  return {
    root,
    headerActions,
    headerMain,
    headerAccount,
    roles,
    explorer,
    tabs,
    editorActions,
    editorMore,
    chart,
    editor,
    editorEmpty,
    editorBar,
    scriptBar,
    panelTabs,
    panelBar,
    panelBody,
    activity,
    workbench,
    center,
    status,
    banner,
  };
}

/** 24 px outline icon, 1.75 px stroke (brand skill §1.2). */
export function icon(d: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "24");
  svg.setAttribute("height", "24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.75");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}
