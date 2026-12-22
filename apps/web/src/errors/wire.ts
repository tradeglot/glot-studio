// Feeds the error log from the rest of the Studio and builds its panel view.
import type { ConvertLanguage, ConvertResult } from "@glot-studio/engine-client";
import { MarkerSeverity, type MarkerData } from "@glot-studio/glot-language";
import { t } from "../i18n";
import { ErrorsView } from "../ui/errors-view";
import type { OutputView } from "../ui/output";
import type { Workspace } from "../workspace/workspace";
import { ErrorLog } from "./log";
import { askReport, sendReport, snippetOf } from "./report";

export interface ErrorFeeds {
  view: ErrorsView;
  log: ErrorLog;
  /** Current diagnostics of a file (from the language server). */
  compile: (path: string, markers: MarkerData[]) => void;
  /** Report items of a conversion accepted into the project as `path`. */
  converted: (path: string, language: ConvertLanguage, source: string, r: ConvertResult) => void;
  /** A chart run or backtest of `path` finished; `error` null means it succeeded. */
  ran: (kind: "run" | "backtest", path: string, error: string | null) => void;
}

export function mountErrors(opts: {
  ws: Workspace;
  output: OutputView;
  reveal: (path: string, line: number, col: number) => void;
  quickFix: (path: string, line: number, col: number) => void;
  fixWithAi: (report: string) => void;
}): ErrorFeeds {
  const log = new ErrorLog();
  const view = new ErrorsView(log, {
    reveal: opts.reveal,
    quickFix: opts.quickFix,
    fixWithAi: opts.fixWithAi,
    send: async (e) => {
      const body = await askReport(e, snippetOf(e, e.path ? opts.ws.files.get(e.path) : undefined));
      if (!body) return;
      try {
        const issue = await sendReport(body);
        opts.output.log(t("errors.report.sent", { issue }));
      } catch (err) {
        opts.output.log(
          t("errors.report.failed", { error: err instanceof Error ? err.message : String(err) }),
        );
      }
    },
  });
  opts.ws.onEdit((path) => log.syncText(path, opts.ws.files.get(path) ?? ""));
  return {
    view,
    log,
    compile: (path, markers) =>
      log.syncCompile(
        path,
        markers
          .filter((m) => m.severity === MarkerSeverity.Error)
          .map((m) => ({
            code: m.code ?? undefined,
            message: m.message,
            line: m.startLineNumber,
            col: m.startColumn,
          })),
      ),
    converted: (path, language, source, r) => {
      const glot = r.glot.split("\n");
      const src = source.split("\n");
      const map = new Map(r.lineMap ?? []);
      for (const it of r.items ?? []) {
        if (it.severity === "info") continue;
        const line = map.get(it.line);
        log.add({
          source: "convert",
          severity: it.severity === "error" ? "error" : "warning",
          code: it.code ?? undefined,
          message: it.message,
          path,
          line,
          snippet: line ? glot[line - 1]?.trim() : undefined,
          language,
          sourceLine: src[it.line - 1]?.trim(),
        });
      }
    },
    ran: (kind, path, error) => {
      if (error) log.add({ source: kind, severity: "error", message: error, path });
      else log.resolve((e) => e.source === kind && e.path === path);
    },
  };
}
