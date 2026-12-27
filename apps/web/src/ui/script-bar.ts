// The bar above the code, after the two editors traders know: the script's name (press to
// rename) and whether it is saved, Run and Add to chart, then Backtest and More. Also the keys:
// Ctrl/Cmd+Enter or F7 run (Pine Editor and MetaEditor), Ctrl/Cmd+S saves now, Alt+Enter gives
// the editor the whole window.
import { downloadText } from "../backtest/html-export";
import { FULL_KEYS, RUN_KEYS, type CodeEditor } from "../editor/editor";
import { t } from "../i18n";
import { programKind } from "../workspace/outline";
import { copyPath } from "../workspace/share";
import type { Workspace } from "../workspace/workspace";
import type { ChartPanel } from "./chart-panel";
import type { Collapse } from "./collapse";
import { h } from "./dom";
import { icon, type Layout } from "./layout";
import { isPhone, PHONE_QUERY } from "./phone";
import { ScriptName } from "./script-name";
import { toast } from "./toast";

const PLAY = "M7 4.5l12 7.5-12 7.5z";
const ADD = "M4 19h16M6 15l4-5 3 3 5-7M4 4v15";
const DONE = "M5 12.5l4.5 4.5L19 7.5";
const PLUS = "M12 5v14M5 12h14";
const EXPAND = "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5";
const SHRINK = "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5";

export interface ScriptBarDeps {
  layout: Layout;
  ws: Workspace;
  editor: CodeEditor;
  chart: ChartPanel;
  collapse: Collapse;
  /** A shared link: run and add work, names stay as they are. */
  readOnly: boolean;
  hasErrors: (path: string) => boolean;
  /** Backtest with the settings known for the chart's prices, else ask for them. */
  backtest: () => Promise<unknown>;
  newFile: () => void;
  showErrors: () => void;
  onError: (message: string) => void;
}

const mac = () => /Mac|iPhone|iPad/.test(navigator.platform);

export function mountScriptBar(d: ScriptBarDeps): { rename: (path?: string) => void } {
  const { layout, ws, editor, chart, collapse } = d;
  const name = new ScriptName(ws, d.readOnly, d.onError);
  const saved = h("span", { class: "script-saved muted", role: "status" });
  const runLabel = h("span", {}, t("script.run"));
  const runButton = h(
    "button",
    {
      type: "button",
      class: "btn btn-primary btn-small script-run",
      "data-action": "run-script",
      title: t("script.runHint", { keys: mac() ? "⌘↵, F7" : "Ctrl+Enter, F7" }),
      onclick: () => void run(),
    },
    icon(PLAY),
    runLabel,
  );
  const addLabel = h("span", {});
  const addButton = h("button", {
    type: "button",
    class: "btn btn-small script-add",
    "data-action": "add-to-chart",
    onclick: () => toggleChart(),
  });
  let running = false;

  const title = (path: string) => path.split("/").pop()!;
  const glot = () => (ws.active?.endsWith(".glot") ? ws.active : null);

  async function run(): Promise<void> {
    const path = glot();
    if (!path || running) return;
    if (d.hasErrors(path)) return refuse();
    const kind = programKind(ws.files.get(path) ?? "");
    if (kind === "library") return toast(t("script.libraryOk"), "note");
    running = true;
    sync();
    try {
      const started = performance.now();
      // The chart draws while it is on the screen, so it comes back first.
      if (kind === "indicator") full(false);
      collapse.set("chart", true);
      const { bars, error } = await chart.runNow(path);
      const ms = Math.round(performance.now() - started);
      // The checker may have found an error only while this ran.
      if (d.hasErrors(path)) return refuse();
      if (error) return toast(t("script.runFailed", { name: title(path), error }), "problem", 8000);
      if (kind === "indicator")
        toast(
          t("script.ran", { name: title(path), bars: bars.toLocaleString("en-US"), ms }),
          "note",
        );
      else await d.backtest();
    } finally {
      running = false;
      sync();
    }
  }

  function refuse(): void {
    d.showErrors();
    toast(t("script.hasErrors"), "problem");
  }

  function toggleChart(): void {
    const path = glot();
    if (!path) return;
    if (chart.studies.isPinned(path)) {
      chart.studies.unpin(path);
      return toast(t("script.removeDone", { name: title(path) }), "note");
    }
    if (d.hasErrors(path)) return refuse();
    full(false);
    collapse.set("chart", true);
    chart.studies.pin(path);
    chart.studies.reveal(path);
    toast(t("script.addDone", { name: title(path) }), "note");
  }

  function sync(): void {
    const path = glot();
    const library = !!path && programKind(ws.files.get(path) ?? "") === "library";
    runButton.disabled = !path || running;
    runLabel.textContent = t(running ? "script.running" : "script.run");
    addButton.disabled = !path || library;
    const on = !!path && chart.studies.isPinned(path);
    addButton.setAttribute("aria-pressed", String(on));
    addButton.title = t(on ? "script.addedHint" : "script.addHint");
    addLabel.textContent = t(on ? "script.added" : "script.add");
    addButton.replaceChildren(icon(on ? DONE : ADD), addLabel);
    // Memory projects (shared links, private windows) are not kept, so nothing claims they are.
    const kept = ws.storeKind !== "memory" && ws.active;
    saved.textContent = kept ? t(ws.saving ? "script.saving" : "script.saved") : "";
  }

  // Full screen: the editor and its results over the whole window; the rest cannot be reached.
  const fullButton = h("button", {
    type: "button",
    class: "area-toggle script-full",
    "data-action": "editor-full",
    onclick: () => full(!isFull()),
  });
  const isFull = () => layout.root.classList.contains("editor-full");
  function full(on: boolean): void {
    if (on && isPhone()) return;
    if (on) collapse.set("editor", true);
    layout.root.classList.toggle("editor-full", on);
    const around = [...layout.root.children, ...layout.workbench.children].filter(
      (el) => el !== layout.workbench && el !== layout.center && el !== layout.banner,
    );
    for (const el of around) el.toggleAttribute("inert", on);
    const label = t(on ? "script.fullExit" : "script.full");
    fullButton.title = label;
    fullButton.setAttribute("aria-label", label);
    fullButton.setAttribute("aria-pressed", String(on));
    fullButton.replaceChildren(icon(on ? SHRINK : EXPAND));
  }

  const plus = h(
    "button",
    {
      type: "button",
      class: "area-toggle tab-new",
      title: t("tabs.new"),
      "aria-label": t("tabs.new"),
      "data-action": "new-tab",
      hidden: d.readOnly,
      onclick: () => d.newFile(),
    },
    icon(PLUS),
  );
  layout.tabs.after(plus, fullButton);
  layout.scriptBar.setAttribute("role", "group");
  layout.scriptBar.setAttribute("aria-label", t("script.bar"));
  layout.scriptBar.prepend(name.el, saved);
  layout.editorActions.prepend(runButton, addButton);
  layout.editorActions.append(layout.editorMore);
  layout.editorMore.prepend(...moreItems(d));
  full(false);

  editor.addAction("glot.run", t("script.run"), RUN_KEYS, () => void run());
  editor.addAction("glot.full", t("script.full"), FULL_KEYS, () => full(!isFull()));
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
      e.preventDefault(); // the browser would save the web page
      void ws.flush();
    } else if (isFull() && e.altKey && e.key === "Enter") {
      e.preventDefault();
      full(false);
    }
  });
  // A phone has no full screen editor, and no button to leave it.
  window.matchMedia(PHONE_QUERY).addEventListener("change", () => full(false));
  ws.onChange(sync);
  ws.onEdit(sync);
  ws.onSaving(sync);
  chart.studies.watch(sync);
  sync();
  return {
    rename: (path) => {
      if (path) ws.open(path);
      collapse.set("editor", true);
      name.edit();
    },
  };
}

function moreItems(d: ScriptBarDeps): HTMLElement[] {
  const { ws, editor } = d;
  const item = (action: string, label: string, run: () => void) =>
    h("button", { class: "btn btn-small", "data-action": action, onclick: run }, label);
  const active = () => ws.active;
  const copy = async () => {
    const path = active();
    if (!path) return;
    try {
      await ws.create(copyPath(path, new Set(ws.files.keys())), ws.files.get(path) ?? "");
    } catch (e) {
      d.onError(e instanceof Error ? e.message : String(e));
    }
  };
  const download = () => {
    const path = active();
    if (path)
      downloadText(path.split("/").pop()!, "text/plain;charset=utf-8", ws.files.get(path) ?? "");
  };
  const items = [
    item("copy-file", t("script.copy"), () => void copy()),
    item("download-file", t("script.download"), download),
    item("format", t("script.format"), () => editor.command("editor.action.formatDocument")),
    item("find", t("script.find"), () => editor.command("editor.action.startFindReplaceAction")),
    item("commands", t("script.commands"), () => editor.command("editor.action.quickCommand")),
  ];
  const writes = new Set(["copy-file", "format"]);
  return d.readOnly ? items.filter((el) => !writes.has(el.dataset.action!)) : items;
}
