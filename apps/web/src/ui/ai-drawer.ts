// AI drawer (design §4.6.4): chat with context chips and slash commands, provider and model on
// every answer, limits shown, edits as diffs with Accept / Reject per hunk, compile after Accept.
import type { EngineClient } from "@glot-studio/engine-client";
import { Agent, type AgentEvent } from "../ai/agent";
import { AiError, MockProvider, type AiProvider } from "../ai/provider";
import type { ProposedEdit, ToolRunner } from "../ai/tools";
import { t, type MessageKey } from "../i18n";
import { diffCard, type DiffOutcome } from "./ai-diff";
import { AiDock } from "./ai-dock";
import { mountAiMcp } from "./ai-mcp";
import { AiSetup } from "./ai-setup";
import { clear, h } from "./dom";
import { isPhone } from "./phone";
import { WaitLine } from "./wait-line";
import { WAITS } from "./wait-time";

export interface AiContext {
  activePath: () => string | null;
  fileText: (path: string) => string | undefined;
  problems: (path: string) => string[];
  lastBacktest: () => string | null;
  setContent: (path: string, text: string) => void;
  /** Adds an accepted new file to the project and opens it. */
  createFile: (path: string, text: string) => Promise<unknown>;
  /** Puts an accepted file on the chart to stay; null when it is there already. */
  toChart: (path: string) => (() => Promise<void>) | null;
}

const SLASH: Record<string, MessageKey> = {
  "/explain": "ai.slash.explain",
  "/fix": "ai.slash.fix",
  "/test": "ai.slash.test",
  "/backtest": "ai.slash.backtest",
};
const CHIPS = ["file", "problems", "backtest"] as const;
type Chip = (typeof CHIPS)[number];

export function aiMode(): "mock" | "byok" {
  return new URLSearchParams(location.search).get("ai") === "mock" ? "mock" : "byok";
}

export class AiDrawer {
  readonly root = h("aside", { class: "ai-drawer", "aria-label": t("ai.title"), hidden: true });
  private readonly log = h("div", { class: "ai-log", "aria-live": "polite" });
  private readonly setup = h("div", { class: "ai-setup" });
  private readonly input = h("textarea", {
    class: "ai-input",
    rows: 3,
    placeholder: t("ai.placeholder"),
    "aria-label": t("ai.placeholder"),
  });
  private readonly send = h(
    "button",
    { class: "btn btn-primary btn-small", "data-action": "ai-send" },
    t("ai.send"),
  );
  private readonly chips = new Map<Chip, HTMLButtonElement>();
  private agent: Agent | null = null;
  /** False while the chosen provider has no key (the conversation is kept). */
  private ready = false;
  /** Called after each diff is decided; `errors` are the compile errors after an Accept. */
  onDecided: (path: string, kind: DiffOutcome["kind"], errors: string[]) => void = () => undefined;
  /** Called after the drawer opens or closes (the chart redraws for its new size). */
  onToggle: () => void = () => undefined;
  private abort: AbortController | null = null;
  /** What the assistant is doing and for how long; above the message box, so it stays in view. */
  private wait: WaitLine | null = null;
  private readonly waitSlot = h("div", { class: "ai-wait" });
  readonly dock = new AiDock(this.root, () => requestAnimationFrame(() => this.onToggle()));

  constructor(
    private readonly ctx: AiContext,
    private readonly makeTools: (propose: (e: ProposedEdit) => void) => ToolRunner,
    private readonly engine: EngineClient | null,
  ) {
    const close = h(
      "button",
      { class: "btn btn-ghost btn-small", "aria-label": t("ai.close") },
      "×",
    );
    close.addEventListener("click", () => this.toggle(false));
    const minimize = h(
      "button",
      {
        class: "btn btn-ghost btn-small",
        "data-action": "ai-minimize",
        "aria-label": t("ai.minimize"),
        title: t("ai.minimize"),
      },
      "–",
    );
    minimize.addEventListener("click", () => this.minimize());
    this.dock.pill.addEventListener("click", () => this.toggle(true));
    const chipRow = h("div", { class: "ai-chips" });
    for (const c of CHIPS) {
      const b = h(
        "button",
        { class: "chip", "aria-pressed": "true", "data-chip": c },
        t(`ai.chip.${c}`),
      );
      b.addEventListener("click", () =>
        b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")),
      );
      this.chips.set(c, b);
      chipRow.append(b);
    }
    this.send.addEventListener("click", () => void this.submit());
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void this.submit();
    });
    this.root.append(
      h(
        "div",
        { class: "ai-head" },
        h("h2", {}, t("ai.title")),
        h("div", { class: "ai-head-actions" }, minimize, close),
      ),
      this.setup,
      mountAiMcp(),
      h("p", { class: "ai-limits muted" }, t("ai.limits")),
      this.log,
      this.waitSlot,
      chipRow,
      h("div", { class: "ai-compose" }, this.input, this.send),
    );
    void this.renderSetup();
  }

  toggle(open = this.root.hidden): void {
    this.root.hidden = !open;
    this.dock.pill.hidden = true;
    this.root.parentElement?.classList.toggle("ai-open", open);
    requestAnimationFrame(() => this.onToggle());
    if (open) this.input.focus();
  }

  /** Hides the drawer but keeps the conversation; a floating button brings it back. */
  minimize(): void {
    this.toggle(false);
    this.dock.pill.hidden = false;
  }

  private async renderSetup(): Promise<void> {
    if (aiMode() === "mock") {
      clear(this.setup);
      return this.use(new MockProvider(this.ctx.activePath));
    }
    const setup = new AiSetup(this.setup);
    setup.onReady = (p) => {
      if (p) this.use(p);
      else this.ready = false;
    };
    await setup.render();
  }

  private use(p: AiProvider): void {
    if (this.agent) this.agent.setProvider(p);
    else
      this.agent = new Agent(
        p,
        this.makeTools((e) => this.propose(e)),
      );
    this.ready = true;
    this.send.disabled = false;
  }

  /** Opens the drawer and asks for a fix of one error (the answer comes back as a diff). */
  fixError(report: string): void {
    void this.ask(`${t("ai.fixError")}\n${report}`);
  }

  /** Opens the drawer and adds a card (for example a strategy check) to the conversation. */
  attach(card: HTMLElement): void {
    this.toggle(true);
    this.log.append(card);
    card.scrollIntoView({ block: "start" });
  }

  /**
   * Opens the drawer and sends `text` as the user's message; false when no model is set up.
   * `answerOnly` asks for an answer in words, no edit (Ask AI to explain on a phone).
   */
  async ask(text: string, shown?: string, answerOnly = false): Promise<boolean> {
    this.toggle(true);
    if (!this.agent || !this.ready) {
      this.input.value = text;
      this.say("error", t("ai.key.needed"));
      return false;
    }
    // Wait for a running answer: submitting during one would stop it.
    while (this.abort) await new Promise((r) => setTimeout(r, 100));
    this.input.value = text;
    await this.submit(shown, answerOnly);
    return true;
  }

  /** `shown` replaces a long generated request in the conversation (the model gets the full text). */
  private async submit(shown?: string, answerOnly = false): Promise<void> {
    if (this.abort) return this.abort.abort();
    const raw = this.input.value.trim();
    if (!raw) return;
    if (!this.agent || !this.ready) {
      this.say("error", t("ai.key.needed"));
      return;
    }
    this.input.value = "";
    this.say("user", shown ?? raw);
    const slash = SLASH[raw.split(/\s/)[0]!];
    const text = slash
      ? `${t(slash)} ${raw.slice(raw.indexOf(" ") + 1 || raw.length)}`.trim()
      : raw;
    this.abort = new AbortController();
    this.send.textContent = t("ai.stop");
    const wait = this.startWait(slash ? raw.split(/\s/)[0]! : answerOnly ? "answer" : "ask");
    let answered = false;
    try {
      let declined = false;
      const onEvent = (e: AgentEvent) => {
        declined ||= e.kind === "refusal" || e.kind === "unfinished";
        this.onEvent(e);
      };
      await this.agent.ask(this.withContext(text), onEvent, this.abort.signal, answerOnly);
      answered = !declined;
    } catch (e) {
      this.say("error", errorText(e));
    } finally {
      wait.end(answered);
      this.wait = null;
      this.dock.pill.removeAttribute("aria-busy");
      this.abort = null;
      this.send.textContent = t("ai.send");
    }
  }

  /** Shows the wait line; `kind` (a slash command, a plain request) has its own usual time. */
  private startWait(kind: string): WaitLine {
    const model = this.agent!.providerLabel;
    const usual = model.startsWith("Local AI") ? WAITS.local : WAITS.code;
    this.wait = new WaitLine(`${model}/${kind}`, usual, t("ai.thinking"), true);
    this.waitSlot.append(this.wait.el);
    this.dock.pill.setAttribute("aria-busy", "true");
    return this.wait;
  }

  private withContext(text: string): string {
    const on = (c: Chip) => this.chips.get(c)?.getAttribute("aria-pressed") === "true";
    const path = this.ctx.activePath();
    const parts: string[] = [];
    if (path && on("file")) {
      const body = (this.ctx.fileText(path) ?? "").slice(0, 20000);
      parts.push(`Current file ${path}:\n\`\`\`glot\n${body}\n\`\`\``);
    }
    if (path && on("problems")) {
      const ps = this.ctx.problems(path);
      parts.push(ps.length ? `Problems:\n${ps.join("\n")}` : "Problems: none");
    }
    const bt = on("backtest") ? this.ctx.lastBacktest() : null;
    if (bt) parts.push(`Last backtest:\n${bt}`);
    return parts.length ? `${parts.join("\n\n")}\n\n${text}` : text;
  }

  private onEvent(e: AgentEvent): void {
    if (e.kind === "tool") this.wait?.say(t("ai.tool", { name: e.name }));
    else if (e.kind === "tool-result") this.wait?.say(t("wait.next"));
    else if (e.kind === "retry") this.wait?.say(t("wait.retry"));
    if (e.kind === "text") this.say("assistant", e.text, `${e.provider} · ${e.model}`);
    else if (e.kind === "tool") this.say("tool", t("ai.tool", { name: e.name }));
    else if (e.kind === "tool-result" && e.isError) this.say("tool", `${e.name}: ${e.content}`);
    else if (e.kind === "refusal") this.say("error", t("ai.refusal"), `${e.provider} · ${e.model}`);
    else if (e.kind === "limit") this.say("error", t("ai.limit"));
    else if (e.kind === "unfinished")
      this.say("error", t(`ai.unfinished.${e.reason}`), `${e.provider} · ${e.model}`);
  }

  private propose(edit: ProposedEdit): void {
    const card = diffCard(
      edit,
      () => this.ctx.fileText(edit.path),
      (o) => void this.decided(o),
      () => !isPhone(),
    );
    this.log.append(card);
    card.scrollIntoView({ block: "nearest" });
  }

  private async decided(o: DiffOutcome): Promise<void> {
    if (o.kind !== "applied") {
      this.onDecided(o.path, o.kind, []);
      return this.agent?.note(
        o.kind === "rejected"
          ? `The user rejected the edit to ${o.path}.`
          : `The edit to ${o.path} was not applied: the file changed.`,
      );
    }
    if (o.created) {
      try {
        await this.ctx.createFile(o.path, o.text);
      } catch (e) {
        this.say("error", errorText(e));
        this.agent?.note(`${o.path} could not be created: ${errorText(e)}`);
        return;
      }
    } else this.ctx.setContent(o.path, o.text);
    if (!this.engine) return this.onDecided(o.path, o.kind, []);
    const { diagnostics } = await this.engine.check([o.path]).catch(() => ({ diagnostics: [] }));
    const errors = diagnostics.filter((d) => d.severity === "error");
    const msg = errors.length
      ? t("ai.check.failed", {
          file: o.path,
          count: errors.length,
          first: `${errors[0]!.code} ${errors[0]!.message}`,
        })
      : t("ai.check.ok", { file: o.path });
    const said = this.say(errors.length ? "error" : "tool", msg);
    const toChart = errors.length ? null : this.ctx.toChart(o.path);
    if (toChart) {
      const add = h(
        "button",
        { type: "button", class: "btn btn-small", "data-action": "ai-to-chart" },
        t("library.add"),
      );
      add.addEventListener("click", () => {
        add.remove();
        void toChart();
      });
      said.append(add);
      add.scrollIntoView({ block: "nearest" });
    }
    const described = errors.map((d) => `${d.code} ${d.message}`);
    this.agent?.note(
      `The user accepted ${o.created ? "the new file" : `${o.accepted} of ${o.total} hunks in`} ${o.path}. Compile check: ${
        errors.length ? described.join("; ") : "no errors"
      }.`,
    );
    this.onDecided(o.path, o.kind, described);
  }

  private say(kind: string, text: string, meta?: string): HTMLElement {
    const el = h(
      "div",
      { class: `ai-msg ai-${kind}` },
      h("div", { class: "ai-text" }, text),
      meta ? h("div", { class: "ai-meta muted" }, meta) : null,
    );
    this.log.append(el);
    el.scrollIntoView({ block: "nearest" });
    return el;
  }
}

function errorText(e: unknown): string {
  if (e instanceof AiError) {
    if (e.kind === "aborted") return t("ai.stopped");
    return `${t(`ai.error.${e.kind}`)} (${e.message})`;
  }
  return e instanceof Error ? e.message : String(e);
}
