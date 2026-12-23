// Connects the extension host to the Studio: chart bars and plotted series, the active file,
// proposed edits shown as a diff with Accept / Reject, chart overlays, panels, and logs in Output.
import type { CodeEditor } from "../editor/editor";
import { ExtensionHost, type HostServices } from "../extensions/host";
import { ExtensionManager } from "../extensions/manager";
import { t } from "../i18n";
import type { Workspace } from "../workspace/workspace";
import { diffCard } from "./ai-diff";
import type { ChartPanel } from "./chart-panel";
import { h } from "./dom";
import type { SidePanes } from "./explorer";
import { wireCommands } from "./extension-commands";
import { themeColors, wireOverlays, wirePanels } from "./extension-points";
import { extensionsView } from "./extensions-view";
import type { Panel } from "./panel";
import { useReportExtensions } from "./report-extensions";

const ms = (time: number) => (time < 1e12 ? time * 1000 : time);

function proposeDialog(
  ws: Workspace,
  editor: CodeEditor,
  ext: string,
  edit: { old: string; new: string; reason: string },
): Promise<"accepted" | "rejected"> {
  const path = ws.active;
  const before = path ? ws.files.get(path) : undefined;
  if (!path || before === undefined) return Promise.resolve("rejected");
  if (before.split(edit.old).length !== 2)
    return Promise.reject(new Error("`old` must occur exactly once"));
  const after = before.replace(edit.old, () => edit.new);
  return new Promise((resolve) => {
    let outcome: "accepted" | "rejected" = "rejected";
    const d = h(
      "dialog",
      { class: "dialog ext-propose", "aria-label": t("ext.propose.title", { ext }) },
      h(
        "form",
        { method: "dialog" },
        h("h2", {}, t("ext.propose.title", { ext })),
        diffCard(
          { path, summary: edit.reason, before, after },
          () => ws.files.get(path),
          (o) => {
            if (o.kind === "applied") {
              editor.setContent(path, o.text);
              outcome = "accepted";
            }
          },
        ),
        h(
          "div",
          { class: "dialog-actions" },
          h("button", { class: "btn", value: "close" }, t("common.close")),
        ),
      ),
    );
    d.addEventListener("close", () => {
      d.remove();
      resolve(outcome);
    });
    document.body.append(d);
    d.showModal();
  });
}

/** The Extensions tab, and what connects once the explorer that holds it is on the page. */
export interface Extensions {
  view: HTMLElement;
  start(side: SidePanes): void;
}

export function startExtensions(
  ws: Workspace,
  editor: CodeEditor,
  chart: ChartPanel,
  panel: Panel,
  log: (m: string) => void,
): Extensions {
  const services: HostServices = {
    candles: () => (chart.shown?.bars ?? []).map((b) => ({ ...b, time: ms(b.time) })),
    series: () => Object.fromEntries((chart.shown?.series ?? []).map((s) => [s.name, s.values])),
    activeText: () => {
      const path = ws.active;
      const text = path ? ws.files.get(path) : undefined;
      return path && text !== undefined ? { path, text } : null;
    },
    proposeEdit: (ext, edit) => proposeDialog(ws, editor, ext, edit),
    log: (ext, text) => log(`[${ext}] ${text}`),
  };
  const host = new ExtensionHost(services, document.body, themeColors);
  useReportExtensions(host);
  wireOverlays(host, chart);
  wireCommands(host, editor, log);
  const mgr = new ExtensionManager(host);
  return {
    view: extensionsView(mgr),
    start(side) {
      wirePanels(host, panel, side);
      mgr.boot().catch((e: Error) => log(t("ext.registryFailed", { error: e.message })));
    },
  };
}
