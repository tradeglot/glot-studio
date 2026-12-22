// Tests view (design §4.6.2): the `test` blocks of the active file, run all or one with
// `test/run`, pass/fail per test and each failure with its line. The list comes from the source
// so it follows typing; results stay until that file changes.
import { EngineError, type EngineClient, type TestResult } from "@glot-studio/engine-client";
import { t } from "../i18n";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

const TEST = /^\s*test\s+"([^"]+)"/;

/** `test "name"` lines of a source: name and 1-based line. */
export function findTests(source: string): { name: string; line: number }[] {
  const out: { name: string; line: number }[] = [];
  source.split("\n").forEach((text, i) => {
    const m = TEST.exec(text);
    if (m) out.push({ name: m[1]!, line: i + 1 });
  });
  return out;
}

export class TestsView implements PanelView {
  readonly id = "tests";
  readonly body = h("div", { class: "tests", "aria-live": "polite" });
  private results = new Map<string, TestResult>();
  private resultsFor: { path: string; source: string } | null = null;
  private busy = false;
  private error: string | null = null;
  /** Called after each update so the tab badge refreshes. */
  onUpdate: () => void = () => undefined;

  constructor(
    private readonly engine: EngineClient | null,
    private readonly ws: Workspace,
    private readonly reveal: (path: string, line: number) => void,
  ) {
    ws.onChange(() => this.render());
    ws.onEdit(() => this.render());
    this.render();
  }

  title = () => t("panel.tests");
  badge = () => {
    const failed = [...this.results.values()].filter((r) => r.status !== "pass").length;
    return this.current() && failed ? String(failed) : "";
  };

  /** Results only count while the file is as it was when they ran. */
  private current(): boolean {
    const path = this.ws.active;
    return (
      !!path && this.resultsFor?.path === path && this.resultsFor.source === this.ws.files.get(path)
    );
  }

  async run(name?: string): Promise<void> {
    const path = this.ws.active;
    if (!this.engine || !path || this.busy) return;
    const source = this.ws.files.get(path) ?? "";
    this.busy = true;
    this.error = null;
    this.render();
    try {
      const r = await this.engine.testRun(path, name);
      if (!this.current()) this.results.clear();
      for (const x of r.tests) this.results.set(x.name, x);
      this.resultsFor = { path, source };
    } catch (e) {
      const glt = e instanceof EngineError ? e.glt : undefined;
      this.error = `${glt ? glt + " " : ""}${e instanceof Error ? e.message : String(e)}`;
    } finally {
      this.busy = false;
      this.render();
      this.onUpdate();
    }
  }

  private render(): void {
    clear(this.body);
    const path = this.ws.active;
    const tests = path?.endsWith(".glot") ? findTests(this.ws.files.get(path) ?? "") : [];
    const fresh = this.current();
    const head = h(
      "div",
      { class: "tests-head" },
      h(
        "button",
        {
          class: "btn btn-small btn-primary",
          "data-action": "run-tests",
          disabled: !this.engine || this.busy || tests.length === 0,
          onclick: () => void this.run(),
        },
        t("tests.runAll"),
      ),
      fresh ? h("span", { class: "muted" }, this.summary()) : null,
      this.busy ? h("span", { class: "muted", "data-state": "running" }, t("tests.running")) : null,
    );
    this.body.append(head);
    if (this.error)
      this.body.append(h("p", { class: "backtest-error", role: "alert" }, this.error));
    if (tests.length === 0) {
      this.body.append(h("p", { class: "muted" }, t("tests.none")));
      return;
    }
    const list = h("ul", { class: "test-list" });
    for (const tc of tests) {
      const r = fresh ? this.results.get(tc.name) : undefined;
      list.append(this.row(path!, tc, r));
    }
    this.body.append(list);
  }

  private summary(): string {
    const all = [...this.results.values()];
    const passed = all.filter((r) => r.status === "pass").length;
    return t("tests.summary", { passed, failed: all.length - passed });
  }

  private row(path: string, tc: { name: string; line: number }, r?: TestResult): HTMLElement {
    const status = r?.status ?? "none";
    const icon = { pass: "✓", fail: "✗", error: "!", none: "○" }[status];
    const label = t(`tests.status.${status}`);
    const problems = r ? [...r.failures, ...(r.error ? [r.error] : [])] : [];
    return h(
      "li",
      { class: `test-row ${status}`, "data-test": tc.name },
      h(
        "div",
        { class: "test-line" },
        h("span", { class: "test-icon", title: label, "aria-label": label }, icon),
        h("button", { class: "test-name", onclick: () => this.reveal(path, tc.line) }, tc.name),
        h(
          "button",
          {
            class: "btn btn-small",
            "data-action": "run-test",
            disabled: !this.engine || this.busy,
            onclick: () => void this.run(tc.name),
          },
          t("tests.run"),
        ),
      ),
      problems.length
        ? h(
            "ul",
            { class: "test-failures" },
            ...problems.map((f) =>
              h(
                "li",
                {},
                h(
                  "button",
                  { class: "test-failure", onclick: () => this.reveal(path, f.line) },
                  h("span", { class: "muted" }, t("tests.line", { line: f.line })),
                  " ",
                  f.message,
                ),
              ),
            ),
          )
        : null,
    );
  }
}
