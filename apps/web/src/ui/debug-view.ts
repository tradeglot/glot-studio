// Run and Debug view (design §4.6.2): bar-step toolbar (step back, step bar, continue, go to bar),
// variables, plots and position at the current bar, and watches (data breakpoints: continue
// stops on the next bar where a watched value changes). The chart highlights the current bar.
import { formatTime } from "../backtest/format";
import { t } from "../i18n";
import type { BarInspection, DapMessage, RunSession } from "@glot-studio/run";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

export interface DebugHost {
  /** Records the active file (through the chart panel, so both show the same run). */
  record(): Promise<void>;
  /** Highlights a bar on the chart, or none. */
  mark(bar: number | null): void;
}

export class DebugView implements PanelView {
  readonly id = "debug";
  readonly body = h("div", { class: "debug" });
  title = () => t("panel.debug");
  private active = false;
  private bar = 0;
  private bars = 0;
  private stopReason = "";
  private at: BarInspection | null = null;
  private watches: string[] = [];
  private busy = false;
  private error = "";

  constructor(
    private readonly session: RunSession | null,
    private readonly host: DebugHost,
  ) {
    session?.onEvent((m) => this.event(m));
    session?.onRecorded((r) => {
      this.bars = r.bars;
      // A new recording (after an edit) resets the engine's session: restore watches and bar.
      if (this.active && r.bars > 0) {
        void this.after(async () => {
          await this.sendWatches();
          await this.session!.request("gotoBar", { bar: Math.min(this.bar, r.bars - 1) });
        });
      }
    });
    this.render();
  }

  /** Jump to a bar (from a chart click). Starts the debugger if needed. */
  async gotoBar(bar: number): Promise<void> {
    if (!this.session) return;
    if (!this.active) await this.start();
    await this.run("gotoBar", { bar });
  }

  private async start(): Promise<void> {
    if (!this.session) return;
    this.error = "";
    await this.host.record();
    if (!this.session.current || this.session.current.bars === 0) {
      this.error = t("debug.cannotStart");
      this.render();
      return;
    }
    this.active = true;
    this.bars = this.session.current.bars;
    await this.sendWatches();
    await this.run("gotoBar", { bar: 0 });
  }

  private async run(command: string, args: Record<string, unknown> = {}): Promise<void> {
    await this.after(async () => {
      this.stopReason = "";
      await this.session!.request(command, args);
    });
  }

  /** Runs one action, then reads the current bar and its values. */
  private async after(action: () => Promise<void>): Promise<void> {
    if (!this.session || this.busy) return;
    this.busy = true;
    try {
      await action();
      const st = await this.session.request("stackTrace", { threadId: 1 });
      const frames = (st.body?.stackFrames ?? []) as { name: string }[];
      this.bar = Number(/bar (\d+)/.exec(frames[0]?.name ?? "")?.[1] ?? this.bar);
      this.at = await this.session.inspect(this.bar);
      this.host.mark(this.bar);
      this.error = "";
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private event(m: DapMessage): void {
    if (m.event === "terminated") this.stopReason = t("debug.end");
    if (m.event === "stopped") {
      const reason = String(m.body?.reason ?? "");
      if (reason === "data breakpoint") this.stopReason = t("debug.hitWatch");
      else if (reason === "exception")
        this.stopReason = t("debug.exception", { error: String(m.body?.text ?? "") });
    }
  }

  private async sendWatches(): Promise<void> {
    if (!this.session) return;
    await this.session.request("setDataBreakpoints", {
      breakpoints: this.watches.map((dataId) => ({ dataId, accessType: "write" })),
    });
  }

  private async addWatch(name: string): Promise<void> {
    if (!this.session || !name || this.watches.includes(name)) return;
    if (!this.active) await this.start();
    const info = await this.session.request("dataBreakpointInfo", { name });
    if (!info.body?.dataId) {
      this.error = t("debug.notWatchable", { name });
      this.render();
      return;
    }
    this.watches.push(name);
    await this.sendWatches();
    this.render();
  }

  private async removeWatch(name: string): Promise<void> {
    this.watches = this.watches.filter((w) => w !== name);
    if (this.active) await this.sendWatches();
    this.render();
  }

  private render(): void {
    clear(this.body);
    if (!this.session) {
      this.body.append(h("p", { class: "muted" }, t("debug.noEngine")));
      return;
    }
    this.body.append(this.toolbar());
    if (this.error) this.body.append(h("p", { class: "debug-error", role: "alert" }, this.error));
    if (!this.active || !this.at) {
      this.body.append(h("p", { class: "muted" }, t("debug.empty")));
      return;
    }
    this.body.append(
      h(
        "div",
        { class: "debug-grid" },
        table(t("debug.variables"), this.at.variables, this.watches, (n) => void this.addWatch(n)),
        table(t("debug.plots"), this.at.plots),
        this.at.position ? table(t("debug.position"), this.at.position) : null,
        this.watchList(),
      ),
    );
  }

  private toolbar(): HTMLElement {
    const btn = (label: string, action: string, onclick: () => void, disabled = false) =>
      h(
        "button",
        {
          class: "btn btn-small",
          "data-debug": action,
          title: label,
          onclick,
          disabled: disabled || this.busy,
        },
        label,
      );
    const goto = h("input", {
      type: "number",
      min: 0,
      max: Math.max(0, this.bars - 1),
      "aria-label": t("debug.gotoBar"),
      class: "debug-goto",
      value: this.active ? this.bar : 0,
    });
    const last = Math.max(0, this.bars - 1);
    return h(
      "div",
      { class: "debug-toolbar" },
      btn(this.active ? t("debug.restart") : t("debug.start"), "start", () => void this.start()),
      btn(
        `◀ ${t("debug.stepBack")}`,
        "back",
        () => void this.run("stepBack"),
        !this.active || this.bar === 0,
      ),
      btn(
        `${t("debug.stepBar")} ▶`,
        "step",
        () => void this.run("barStep", { count: 1 }),
        !this.active || this.bar >= last,
      ),
      btn(
        `${t("debug.continue")} ▶▶`,
        "continue",
        () => void this.run("continue"),
        !this.active || this.bar >= last,
      ),
      h(
        "form",
        {
          class: "debug-goto-form",
          onsubmit: (e: Event) => {
            e.preventDefault();
            void this.gotoBar(Number(goto.value));
          },
        },
        goto,
        h(
          "button",
          { class: "btn btn-small", "data-debug": "goto", disabled: this.busy },
          t("debug.gotoBar"),
        ),
      ),
      this.active && this.at
        ? h(
            "span",
            { class: "debug-where", "data-debug-bar": String(this.bar) },
            t("debug.where", {
              bar: this.bar.toLocaleString("en-US"),
              last: last.toLocaleString("en-US"),
              time: formatTime(this.at.time),
            }),
          )
        : null,
      this.stopReason ? h("span", { class: "muted" }, this.stopReason) : null,
    );
  }

  private watchList(): HTMLElement {
    const input = h("input", {
      class: "debug-watch-input",
      placeholder: t("debug.watchPlaceholder"),
      "aria-label": t("debug.watch"),
    });
    return h(
      "section",
      { class: "debug-section" },
      h("h4", {}, t("debug.watch")),
      h("p", { class: "muted" }, t("debug.watchHint")),
      h(
        "ul",
        { class: "debug-watches" },
        ...this.watches.map((w) =>
          h(
            "li",
            {},
            h("code", {}, w),
            " = ",
            h("span", { class: "mono" }, this.at?.variables[w] ?? "na"),
            " ",
            h(
              "button",
              {
                class: "btn btn-small",
                onclick: () => void this.removeWatch(w),
                "aria-label": `${t("debug.unwatch")} ${w}`,
              },
              "×",
            ),
          ),
        ),
      ),
      h(
        "form",
        {
          onsubmit: (e: Event) => {
            e.preventDefault();
            void this.addWatch(input.value.trim());
          },
        },
        input,
        h("button", { class: "btn btn-small" }, t("debug.addWatch")),
      ),
    );
  }
}

function table(
  title: string,
  values: Record<string, string>,
  watched: string[] = [],
  onWatch?: (name: string) => void,
): HTMLElement {
  const entries = Object.entries(values);
  return h(
    "section",
    { class: "debug-section" },
    h("h4", {}, title),
    entries.length === 0
      ? h("p", { class: "muted" }, "—")
      : h(
          "table",
          { class: "debug-table" },
          h(
            "tbody",
            {},
            ...entries.map(([name, value]) =>
              h(
                "tr",
                {},
                h("th", { scope: "row" }, name),
                h("td", { class: "mono" }, value),
                onWatch
                  ? h(
                      "td",
                      {},
                      watched.includes(name)
                        ? "●"
                        : h(
                            "button",
                            {
                              class: "link",
                              title: t("debug.addWatch"),
                              onclick: () => onWatch(name),
                            },
                            t("debug.addWatch"),
                          ),
                    )
                  : null,
              ),
            ),
          ),
        ),
  );
}
