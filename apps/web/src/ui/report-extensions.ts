// Report sections from extensions (Extension API §1): each running extension's section renders
// the open glot-report as declarative blocks (text, metrics, tables) that the Studio draws in the
// report's own style. A section that fails or is slow shows a short note instead.
import { LIMITS } from "@tradeglotnpm/extension-api";
import type { ExtensionHost, ReportBlock } from "../extensions/host";
import { t } from "../i18n";
import { h } from "./dom";

let host: ExtensionHost | null = null;

export function useReportExtensions(h_: ExtensionHost): void {
  host = h_;
}

function block(b: ReportBlock): HTMLElement {
  if (b.kind === "metric")
    return h(
      "div",
      { class: "ext-metric" },
      h("span", { class: "muted" }, String(b.label ?? "")),
      h("strong", {}, String(b.value ?? "")),
      b.hint ? h("small", { class: "muted" }, String(b.hint)) : "",
    );
  if (b.kind === "table")
    return h(
      "table",
      { class: "ext-table" },
      h("thead", {}, h("tr", {}, ...(b.columns ?? []).map((c) => h("th", {}, String(c))))),
      h(
        "tbody",
        {},
        ...(b.rows ?? [])
          .slice(0, LIMITS.tableRows)
          .map((r) => h("tr", {}, ...r.map((c) => h("td", {}, String(c))))),
      ),
    );
  return h("p", {}, String(b.text ?? ""));
}

/** Sections for `report`, filled in as each extension answers; null when none are registered. */
export function reportExtensionSections(report: unknown): HTMLElement | null {
  const sections = host?.contributions("report") ?? [];
  if (!host || !sections.length) return null;
  const run = host;
  return h(
    "div",
    { class: "report-ext" },
    ...sections.map((s) => {
      const body = h(
        "div",
        { class: "ext-blocks" },
        h("p", { class: "muted" }, t("ext.section.loading")),
      );
      // The report itself goes only to extensions with `data.read` "report" (Extension API §3).
      const allowed = run.manifest(s.ext)?.permissions?.data?.read?.includes("report");
      run.invoke(s.ext, "report", s.id, allowed ? report : null).then(
        (blocks) => {
          body.replaceChildren(
            ...(Array.isArray(blocks)
              ? (blocks as ReportBlock[]).slice(0, LIMITS.reportBlocks).map(block)
              : []),
          );
        },
        (e: Error) =>
          body.replaceChildren(
            h("p", { class: "dialog-error" }, t("ext.section.failed", { error: e.message })),
          ),
      );
      return h(
        "section",
        { class: "report-ext-section", "data-ext": s.ext },
        h(
          "h3",
          {},
          s.title,
          h("small", { class: "muted" }, ` · ${t("ext.section.from", { ext: s.ext })}`),
        ),
        body,
      );
    }),
  );
}
