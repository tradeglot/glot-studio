// Profiler (design §4.6.2): `profile/run` on the active file and a price file. Steps are counted
// evaluations, not time, so a profile repeats exactly; shown against the local steps-per-bar
// limit, with steps per bar over the run and the most expensive lines and functions.
import { EngineError, type EngineClient, type ProfileResult } from "@glot-studio/engine-client";
import { datasetName } from "../backtest/config";
import { formatDecimal, formatTime } from "../backtest/format";
import { t } from "../i18n";
import { importSymbols, symbolFromFile } from "../run/symbols";
import { isSampleData, SAMPLE_SYMBOL } from "../workspace/sample-data";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

const NS = "http://www.w3.org/2000/svg";
const n0 = (v: number) => formatDecimal(v, 0);

export class ProfilerView implements PanelView {
  readonly id = "profiler";
  readonly body = h("div", { class: "profiler", "aria-live": "polite" });
  private readonly data = h("select", { class: "profiler-data", "aria-label": t("profiler.data") });
  private readonly button = h(
    "button",
    {
      class: "btn btn-small btn-primary",
      "data-action": "profile",
      onclick: () => void this.run(),
    },
    t("profiler.run"),
  );
  private readonly out = h("div", { class: "profiler-out" });
  private busy = false;

  constructor(
    private readonly engine: EngineClient | null,
    private readonly ws: Workspace,
    private readonly reveal: (path: string, line: number) => void,
  ) {
    this.body.append(h("div", { class: "profiler-head" }, this.button, this.data), this.out);
    this.out.append(h("p", { class: "muted" }, t("profiler.empty")));
    ws.onChange(() => this.sync());
    this.sync();
  }

  title = () => t("panel.profiler");

  private sync(): void {
    const files = [...this.ws.files.keys()].filter((f) => f.endsWith(".csv"));
    const keep = this.data.value;
    clear(this.data);
    for (const f of files) this.data.append(h("option", { value: f, selected: f === keep }, f));
    this.button.disabled =
      this.busy || !this.engine || !this.ws.active?.endsWith(".glot") || !files.length;
  }

  async run(): Promise<void> {
    const entry = this.ws.active;
    const file = this.data.value;
    if (!this.engine || !entry || !file || this.busy) return;
    this.busy = true;
    this.sync();
    clear(this.out);
    this.out.append(h("p", { class: "muted", "data-state": "running" }, t("profiler.running")));
    try {
      const dataset = datasetName(file);
      const symbol = isSampleData(file) ? SAMPLE_SYMBOL : symbolFromFile(file);
      const d = await this.engine.importData({ file, dataset, symbol, profile: { costs: "none" } });
      const others = [...this.ws.files.keys()].filter((f) => f.endsWith(".csv") && f !== file);
      await importSymbols(this.engine, others);
      const r = await this.engine.profile({
        entry,
        data: { dataset, symbol, timeframe: d.timeframe, from: d.from, to: d.to },
      });
      clear(this.out);
      this.out.append(this.render(entry, r));
    } catch (e) {
      clear(this.out);
      const glt = e instanceof EngineError ? e.glt : undefined;
      const msg = e instanceof Error ? e.message : String(e);
      this.out.append(
        h("p", { class: "backtest-error", role: "alert" }, `${glt ? glt + " " : ""}${msg}`),
      );
    } finally {
      this.busy = false;
      this.sync();
    }
  }

  private render(entry: string, r: ProfileResult): HTMLElement {
    const source = (this.ws.files.get(entry) ?? "").split("\n");
    const tile = (label: string, value: string, hint?: string) =>
      h(
        "div",
        { class: "prof-tile" },
        h("span", { class: "muted" }, label),
        h("strong", {}, value),
        hint ? h("small", { class: "muted" }, hint) : null,
      );
    const used = Math.min(100, r.limit.usedPct);
    const meter = h(
      "div",
      {
        class: "prof-meter",
        role: "meter",
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": used,
        "aria-label": t("profiler.limit"),
      },
      h("div", { class: "prof-meter-fill", style: `width: ${Math.max(used, 0.5)}%` }),
    );
    return h(
      "div",
      { class: "prof-result", "data-profile": entry },
      h(
        "div",
        { class: "prof-tiles" },
        tile(t("profiler.bars"), n0(r.bars)),
        tile(t("profiler.p50"), n0(r.steps.perBarP50)),
        tile(t("profiler.p95"), n0(r.steps.perBarP95)),
        tile(
          t("profiler.max"),
          n0(r.steps.perBarMax),
          r.steps.maxBarTime !== null ? formatTime(r.steps.maxBarTime) : undefined,
        ),
      ),
      h(
        "div",
        { class: "prof-limit" },
        h(
          "span",
          {},
          t("profiler.limitText", {
            pct: formatDecimal(r.limit.usedPct, 2),
            limit: n0(r.limit.stepsPerBar),
          }),
        ),
        meter,
      ),
      sparkline(r.perBar),
      r.error ? h("p", { class: "backtest-error" }, r.error) : null,
      h("h4", {}, t("profiler.lines")),
      table(
        [
          t("tests.line", { line: "" }).trim(),
          t("profiler.code"),
          t("profiler.steps"),
          t("profiler.share"),
        ],
        r.lines.map((l) => [
          h(
            "button",
            { class: "prof-line", onclick: () => this.reveal(entry, l.line) },
            String(l.line),
          ),
          h("code", {}, (source[l.line - 1] ?? "").trim().slice(0, 80)),
          n0(l.steps),
          share(l.pct),
        ]),
      ),
      r.functions.length
        ? h(
            "div",
            {},
            h("h4", {}, t("profiler.functions")),
            table(
              [
                t("profiler.function"),
                t("profiler.calls"),
                t("profiler.steps"),
                t("profiler.share"),
              ],
              r.functions.map((f) => [f.name, n0(f.calls), n0(f.steps), share(f.pct)]),
            ),
          )
        : null,
      h("p", { class: "muted" }, t("profiler.note")),
    );
  }
}

function share(pct: number): HTMLElement {
  return h(
    "span",
    { class: "prof-share" },
    h("span", {
      class: "prof-share-bar",
      style: `width: ${(Math.min(100, pct) * 0.6).toFixed(1)}px`,
    }),
    h("span", {}, `${formatDecimal(pct, 1)}%`),
  );
}

function table(head: string[], rows: (Node | string)[][]): HTMLElement {
  return h(
    "div",
    { class: "table-scroll" },
    h(
      "table",
      { class: "prof-table" },
      h("thead", {}, h("tr", {}, ...head.map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((c) => h("td", {}, c))))),
    ),
  );
}

/** Steps per bar over the run, at most 600 points (each the maximum of its bucket). */
function sparkline(perBar: number[]): SVGElement {
  const W = 600;
  const H = 60;
  const buckets = Math.min(W, perBar.length);
  const pts: number[] = [];
  for (let i = 0; i < buckets; i++) {
    const a = Math.floor((i * perBar.length) / buckets);
    const b = Math.max(a + 1, Math.floor(((i + 1) * perBar.length) / buckets));
    pts.push(Math.max(...perBar.slice(a, b)));
  }
  const max = Math.max(1, ...pts);
  const d = pts
    .map(
      (v, i) =>
        `${i === 0 ? "M" : "L"}${((i / Math.max(1, buckets - 1)) * W).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`,
    )
    .join("");
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "prof-spark");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", t("profiler.spark"));
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", d);
  svg.append(path);
  return svg;
}
