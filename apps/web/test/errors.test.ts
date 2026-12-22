import { describe, expect, it } from "vitest";
import { ErrorLog, describeEntry } from "../src/errors/log";
import { reportBody, snippetOf } from "../src/errors/report";

(globalThis as Record<string, unknown>).__STUDIO_VERSION__ = "0.0.0-test";

describe("ErrorLog", () => {
  it("opens compile errors and closes them when the compiler stops reporting", () => {
    const log = new ErrorLog(null);
    log.syncCompile("src/a.glot", [
      { code: "GLT-E0001", message: "expected `)`", line: 3, col: 9 },
    ]);
    expect(log.openCount()).toBe(1);
    log.syncCompile("src/a.glot", [
      { code: "GLT-E0001", message: "expected `)`", line: 4, col: 9 },
    ]);
    expect(log.list()).toHaveLength(1);
    log.syncCompile("src/a.glot", []);
    expect(log.openCount()).toBe(0);
    expect(log.list()[0]!.status).toBe("fixed");
  });

  it("closes a conversion entry once its Glot line is rewritten", () => {
    const log = new ErrorLog(null);
    log.add({
      source: "convert",
      severity: "warning",
      message: "not converted",
      path: "src/b.glot",
      line: 4,
      snippet: "// not converted: x = chart.fg_color",
    });
    log.syncText("src/b.glot", "glot 0.3\n  // not converted: x = chart.fg_color\n");
    expect(log.openCount()).toBe(1);
    log.syncText("src/b.glot", "glot 0.3\nlet x = #FFFFFF\n");
    expect(log.openCount()).toBe(0);
  });

  it("run and backtest entries close after a clean run", () => {
    const log = new ErrorLog(null);
    log.add({ source: "run", severity: "error", message: "division by zero", path: "src/c.glot" });
    log.resolve((e) => e.source === "run" && e.path === "src/c.glot");
    log.clearFixed();
    expect(log.list()).toHaveLength(0);
  });
});

describe("error reports", () => {
  const entry = new ErrorLog(null).add({
    source: "convert",
    severity: "warning",
    code: "GLT-W1301",
    message: "`chart.fg_color` is not converted",
    path: "src/b.glot",
    line: 2,
    language: "pine",
    sourceLine: "plot(close, color = chart.fg_color)",
  });
  it("sends code only with consent", () => {
    const code = snippetOf(
      entry,
      "glot 0.3\n// not converted: plot(close, color = chart.fg_color)\n",
    );
    expect(code).toContain("chart.fg_color");
    expect(reportBody(entry, false, code).snippet).toBe("");
    expect(reportBody(entry, true, code)).toMatchObject({
      consent: true,
      language: "pine",
      kind: "convert",
    });
    expect(describeEntry(entry)).toContain("src/b.glot:2");
  });
});
