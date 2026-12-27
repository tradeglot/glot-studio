// A program the assistant wrote in the chat: the code with "Add to chart", "Save to library", Open
// code and Copy, so nothing has to be copied by hand. Pressing a button is the person's consent to
// keep the code they see; it becomes a new project file and never changes one that exists.
import { t } from "../../i18n";
import { saveCode, savedPath, type Code, type ToChart } from "../../library/saved";
import type { Workspace } from "../../workspace/workspace";
import type { ChartPanel } from "../chart-panel";
import { h } from "../dom";
import { toast } from "../toast";

export interface CodeActions {
  /** Where this code is kept, and whether it is on the chart. */
  state: (code: Code) => { path: string | null; onChart: boolean };
  toChart: (code: Code) => Promise<void>;
  save: (code: Code) => Promise<void>;
  open: (code: Code) => Promise<void>;
  showSaved: (path: string) => void;
  /** Calls `fn` when files or the chart's scripts change. */
  watch: (fn: () => void) => void;
}

export function codeActions(d: {
  ws: Workspace;
  chart: ChartPanel;
  toChart: ToChart;
  openCode: (path: string) => void;
  showSaved: (path: string) => void;
}): CodeActions {
  const { ws, chart } = d;
  return {
    state: (code) => {
      const path = savedPath(ws, code);
      return { path, onChart: path !== null && chart.studies.isPinned(path) };
    },
    toChart: async (code) => d.toChart(await saveCode(ws, code)),
    save: async (code) => {
      await saveCode(ws, code);
      toast(t(ws.storeKind === "memory" ? "code.savedShort" : "code.saved"), "note");
    },
    open: async (code) => d.openCode(await saveCode(ws, code)),
    showSaved: d.showSaved,
    watch: (fn) => {
      ws.onChange(fn);
      ws.onEdit(fn);
      chart.studies.watch(fn);
    },
  };
}

export function codeCard(code: Code & { ok: boolean }, actions: CodeActions): HTMLElement {
  let busy = false;
  const act = (name: string, cls: string, run: () => Promise<void> | void) => {
    const el = h("button", { type: "button", class: `btn btn-small ${cls}`, "data-action": name });
    el.addEventListener("click", () => {
      if (busy) return;
      busy = true;
      void Promise.resolve()
        .then(run)
        .catch((e: unknown) => {
          const error = e instanceof Error ? e.message : String(e);
          toast(t("code.failed", { error }), "problem", 8000);
        })
        .finally(() => (busy = false));
    });
    return el;
  };
  const chart = act("code-chart", "btn-primary", () => actions.toChart(code));
  const save = act("code-save", "", () => {
    const { path } = actions.state(code);
    return path ? actions.showSaved(path) : actions.save(code);
  });
  const open = act("code-open", "", () => actions.open(code));
  open.textContent = t("library.samples.open");
  const copy = act("code-copy", "", () =>
    navigator.clipboard.writeText(code.source).then(
      () => toast(t("code.copied"), "note"),
      () => toast(t("code.copyFailed"), "problem"),
    ),
  );
  copy.textContent = t("code.copy");
  const paint = () => {
    const { path, onChart } = actions.state(code);
    chart.textContent = t(onChart ? "code.seeChart" : "library.add");
    save.textContent = t(path ? "code.see" : "code.save");
  };
  actions.watch(paint);
  paint();
  const label = t("code.label", { name: code.name });
  return h(
    "article",
    { class: "areport-card code-card", "aria-label": label },
    h(
      "header",
      { class: "code-card-head" },
      h("strong", {}, code.name),
      h(
        "small",
        { "data-ok": String(code.ok), class: "muted" },
        t(code.ok ? "code.ok" : "code.check"),
      ),
    ),
    h("pre", { class: "library-code", tabindex: 0, "aria-label": label }, code.source),
    h("div", { class: "code-card-actions" }, chart, save, open, copy),
  );
}
