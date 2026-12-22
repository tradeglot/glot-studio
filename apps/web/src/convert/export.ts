// "Export" button: the active Glot file as Pine Script v6, MQL5 or MQL4, written by the conversion
// service. The dialog shows the code, every line that is not exact on the target, and saves or
// copies the file. While a TODO stands in the code the file does not run, and the dialog says so.
import {
  EngineError,
  ErrorCode,
  type ExportResult,
  type ExportService,
  type ExportTarget,
} from "@glot-studio/engine-client";
import { t, type MessageKey } from "../i18n";
import { clear, h } from "../ui/dom";
import type { Workspace } from "../workspace/workspace";

const TARGETS: [ExportTarget, MessageKey][] = [
  ["pine-v6", "export.target.pine-v6"],
  ["mql5", "export.target.mql5"],
  ["mql4", "export.target.mql4"],
];
const EXTENSION: Record<ExportTarget, string> = { "pine-v6": "pine", mql5: "mq5", mql4: "mq4" };

/** `src/sma_cross.glot` to `sma_cross.pine` or `sma_cross.mq5`. */
export function exportName(path: string, target: ExportTarget): string {
  const stem = path
    .split("/")
    .pop()!
    .replace(/\.glot$/i, "");
  return `${stem || "script"}.${EXTENSION[target]}`;
}

export function exportButton(opts: {
  ws: Workspace;
  service: () => Promise<ExportService>;
  /** Opens the Glot file at a report line. */
  reveal: (path: string, line: number) => void;
}): HTMLButtonElement {
  return h(
    "button",
    {
      class: "btn btn-small",
      "data-action": "export-code",
      title: t("export.hint"),
      onclick: () => openExport(opts),
    },
    t("export.button"),
  );
}

function openExport({ ws, service, reveal }: Parameters<typeof exportButton>[0]): void {
  const path = ws.active?.endsWith(".glot") ? ws.active : null;
  const target = h(
    "select",
    { name: "export-target" },
    ...TARGETS.map(([v, key]) => h("option", { value: v }, t(key))),
  );
  const body = h("div", { class: "export-body", "aria-live": "polite" });
  const status = h("span", { class: "muted", role: "status" });
  const copy = h("button", { type: "button", class: "btn", "data-action": "export-copy" });
  copy.textContent = t("export.copy");
  const save = h("button", {
    type: "button",
    class: "btn btn-primary",
    "data-action": "export-save",
  });
  save.textContent = t("export.save");
  let shown: ExportResult | null = null;
  let latest = 0;

  const run = async () => {
    const turn = ++latest;
    shown = null;
    copy.disabled = save.disabled = true;
    status.textContent = "";
    body.replaceChildren(
      h("p", { class: "muted" }, t(path ? "export.running" : "export.needGlot")),
    );
    if (!path) return;
    try {
      const params = {
        source: ws.files.get(path) ?? "",
        target: target.value as ExportTarget,
      };
      const r = await (await service()).export(params);
      if (turn !== latest) return; // another target was picked meanwhile
      shown = r;
      copy.disabled = save.disabled = false;
      showResult(body, r, (line) => {
        dialog.close();
        reveal(path, line);
      });
    } catch (e) {
      if (turn === latest) showError(body, e);
    }
  };
  target.addEventListener("change", () => void run());
  copy.addEventListener("click", async () => {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(shown.code);
      status.textContent = t("export.copied");
    } catch {
      status.textContent = t("export.copyManually");
    }
  });
  save.addEventListener("click", () => {
    if (!shown || !path) return;
    const name = exportName(path, shown.target);
    download(name, shown.code);
    status.textContent = t("export.saved", { file: name });
  });

  const dialog = h(
    "dialog",
    { class: "dialog dialog-export", "aria-labelledby": "export-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "export-title" }, t("export.title", { file: path ?? "" })),
      h("label", { class: "field field-inline" }, t("export.target"), target),
      body,
      h("p", { class: "muted export-risk" }, t("export.risk")),
      h(
        "div",
        { class: "dialog-actions" },
        status,
        h("span", { class: "spacer" }),
        h("button", { class: "btn", value: "close" }, t("common.close")),
        copy,
        save,
      ),
    ),
  );
  dialog.addEventListener("close", () => {
    latest++;
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
  void run();
}

function showResult(body: HTMLElement, r: ExportResult, pick: (line: number) => void): void {
  const { summary: s } = r;
  const vars = { none: s.none.toLocaleString("en-US"), approx: s.approx.toLocaleString("en-US") };
  const verdict = !s.complete ? "export.incomplete" : s.approx ? "export.approx" : "export.exact";
  clear(body);
  body.append(
    h(
      "p",
      {
        class: s.complete ? "export-verdict" : "export-verdict dialog-error",
        "data-state": s.complete ? "complete" : "incomplete",
      },
      t(verdict, vars),
    ),
    h("pre", { class: "export-code", tabindex: 0, "aria-label": t("export.code") }, r.code),
  );
  if (r.items.length === 0) return;
  body.append(
    h(
      "ul",
      { class: "problem-list review-items" },
      ...r.items.map((it) =>
        h(
          "li",
          {
            class: "problem",
            "data-level": it.level,
            tabindex: it.line > 0 ? 0 : null,
            onclick: it.line > 0 ? () => pick(it.line) : null,
            onkeydown:
              it.line > 0
                ? (e: Event) => (e as KeyboardEvent).key === "Enter" && pick(it.line)
                : null,
          },
          it.code ? h("span", { class: "problem-code" }, it.code) : null,
          h("span", {}, `${t(`export.level.${it.level}`)}: ${it.message}`),
          it.line > 0
            ? h("span", { class: "problem-where" }, t("export.line", { line: it.line }))
            : null,
        ),
      ),
    ),
  );
}

function showError(body: HTMLElement, e: unknown): void {
  const err = e instanceof EngineError ? e : null;
  const offline =
    err?.code === ErrorCode.NotSupportedHere || err?.code === ErrorCode.MethodNotFound;
  body.replaceChildren(
    h(
      "p",
      { class: "dialog-error", role: "alert" },
      err?.glt ? h("span", { class: "problem-code" }, err.glt) : null,
      err?.glt ? " " : "",
      offline ? t("export.offline") : e instanceof Error ? e.message : String(e),
    ),
  );
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = h("a", { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
