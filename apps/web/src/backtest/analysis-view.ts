// Analyses bar under a backtest report: one button per analysis, the result below it. Errors keep
// their GLT code (GLT-E1203 too few bars for the windows, GLT-E1204 too few trades).
import { EngineError } from "@glot-studio/engine-client";
import { t } from "../i18n";
import { clear, h } from "../ui/dom";
import {
  ANALYSES,
  NoInputsError,
  type AnalysisKind,
  type AnalysisOptions,
  type AnalysisResult,
} from "./analysis";
import { renderAnalysis } from "./analysis-render";

export type Analyze = (kind: AnalysisKind, opts: AnalysisOptions) => Promise<AnalysisResult>;

export function analysisPanel(analyze: Analyze, currency: string): HTMLElement {
  const out = h("div", { class: "analysis-out", "aria-live": "polite" });
  const method = h(
    "select",
    { class: "analysis-method", "aria-label": t("analysis.mc.methodLabel") },
    ...(["shuffle", "bootstrap", "skip"] as const).map((m) =>
      h("option", { value: m }, t(`analysis.mc.method.${m}`)),
    ),
  );
  const buttons = ANALYSES.map((kind) =>
    h(
      "button",
      { class: "btn btn-small", "data-analysis": kind, onclick: () => void run(kind) },
      t(`analysis.${kind}`),
    ),
  );
  let busy = false;
  async function run(kind: AnalysisKind): Promise<void> {
    if (busy) return;
    busy = true;
    buttons.forEach((b) => {
      b.disabled = true;
      b.classList.toggle("active", b.dataset.analysis === kind);
    });
    clear(out);
    out.append(h("p", { class: "muted", "data-state": "running" }, t("analysis.running")));
    try {
      const opts = { method: method.value as AnalysisOptions["method"] };
      const res = await analyze(kind, opts);
      clear(out);
      out.append(renderAnalysis(res, currency));
    } catch (e) {
      clear(out);
      out.append(failure(e));
    } finally {
      busy = false;
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  return h(
    "section",
    { class: "analysis" },
    h(
      "div",
      { class: "analysis-actions", role: "toolbar", "aria-label": t("analysis.title") },
      h("span", { class: "analysis-label" }, t("analysis.title")),
      ...buttons,
      method,
    ),
    out,
  );
}

function failure(e: unknown): HTMLElement {
  if (e instanceof NoInputsError) return h("p", { class: "muted" }, t("analysis.opt.noInputs"));
  const glt = e instanceof EngineError ? (e.glt ?? null) : null;
  const message = e instanceof Error ? e.message : String(e);
  return h(
    "div",
    { class: "backtest-error", role: "alert" },
    h("p", {}, glt ? h("span", { class: "problem-code" }, glt) : null, glt ? " " : "", message),
  );
}
