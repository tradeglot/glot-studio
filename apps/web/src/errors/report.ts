// "Send report" for an error log entry: the user sees exactly what is sent and chooses whether
// their code goes with it (unticked by default). Sent to `/api/report`, which files it as an issue
// for the TradeGlot team.
import { t } from "../i18n";
import { h } from "../ui/dom";
import type { ErrorEntry } from "./log";

export const REPORT_URL = "/api/report";

export interface ReportBody {
  kind: ErrorEntry["source"];
  language: string;
  code: string;
  message: string;
  consent: boolean;
  snippet: string;
  studio: string;
}

/** The report for an entry; the code snippet only when `consent` is true. */
export function reportBody(e: ErrorEntry, consent: boolean, codeText: string): ReportBody {
  return {
    kind: e.source,
    language: e.language ?? "glot",
    code: e.code ?? "",
    message: e.message,
    consent,
    snippet: consent ? codeText : "",
    studio: __STUDIO_VERSION__,
  };
}

/** The code shared with consent: the source line (conversion) and the Glot line around it. */
export function snippetOf(e: ErrorEntry, fileText: string | undefined): string {
  const parts: string[] = [];
  if (e.sourceLine) parts.push(e.sourceLine);
  if (fileText && e.line) {
    const lines = fileText.split("\n");
    const from = Math.max(0, e.line - 3);
    parts.push(lines.slice(from, e.line + 2).join("\n"));
  } else if (e.snippet) {
    parts.push(e.snippet);
  }
  return parts.join("\n\n// Glot\n").slice(0, 4000);
}

/** Shows what will be sent; resolves with the body to send, or null when cancelled. */
export function askReport(e: ErrorEntry, code: string): Promise<ReportBody | null> {
  const consent = h("input", { type: "checkbox", name: "consent" });
  const preview = h("pre", { class: "report-preview" });
  const sync = () => {
    preview.textContent = JSON.stringify(reportBody(e, consent.checked, code), null, 2);
  };
  consent.addEventListener("change", sync);
  sync();
  const dialog = h(
    "dialog",
    { class: "dialog dialog-wide", "aria-labelledby": "report-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "report-title" }, t("errors.report.title")),
      h("p", { class: "muted" }, t("errors.report.help")),
      code ? h("label", { class: "check" }, consent, t("errors.report.consent")) : null,
      preview,
      h(
        "div",
        { class: "dialog-actions" },
        h("button", { class: "btn", value: "cancel", formnovalidate: true }, t("common.cancel")),
        h("button", { class: "btn btn-primary", value: "send" }, t("errors.report.send")),
      ),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "send" ? reportBody(e, consent.checked, code) : null);
    });
  });
}

/** Posts a report; returns the issue number, or throws with a message to show. */
export async function sendReport(body: ReportBody, url = REPORT_URL): Promise<number> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { issue?: number; error?: string };
  if (!res.ok || typeof data.issue !== "number") {
    throw new Error(
      res.status === 503 ? t("errors.report.off") : (data.error ?? `HTTP ${res.status}`),
    );
  }
  return data.issue;
}
