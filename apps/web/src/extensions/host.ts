// Runs installed extensions, one sandboxed iframe each (runtime.ts), and answers their calls.
// Every call is checked against the extension's manifest: a contribution must be declared, and
// data or editor access needs its permission. There is no trading, account or deploy call at all.
import { LIMITS } from "@tradeglotnpm/extension-api";
import type { Manifest } from "./manifest";
import { sandboxDocument } from "./runtime";

export interface ReportBlock {
  kind: "text" | "metric" | "table";
  text?: string;
  label?: string;
  value?: string;
  hint?: string;
  columns?: string[];
  rows?: string[][];
}

/** What the Studio lets extensions reach; main.ts supplies it. */
export interface HostServices {
  candles(): { time: number; open: number; high: number; low: number; close: number }[];
  series(): Record<string, (number | null)[]>;
  activeText(): { path: string; text: string } | null;
  /** Shows the edit as a diff; resolves with the user's choice. */
  proposeEdit(
    id: string,
    edit: { old: string; new: string; reason: string },
  ): Promise<"accepted" | "rejected">;
  log(id: string, text: string): void;
}

export interface Registered {
  ext: string;
  kind: "command" | "report" | "panel" | "overlay";
  id: string;
  title: string;
}

const KIND_KEY = {
  command: "commands",
  report: "reportSections",
  panel: "panels",
  overlay: "chartOverlays",
} as const;

interface Running {
  manifest: Manifest;
  frame: HTMLIFrameElement;
  /** Visible panel frames and the panel each one shows. */
  panels: Map<HTMLIFrameElement, string>;
  calls: Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>;
  seq: number;
  code: string;
  settle: { resolve: () => void; reject: (e: Error) => void };
}

/** Bars whose open time is in the asked range, both ends included. */
export function inRange<T extends { time: number }>(bars: T[], range: unknown): T[] {
  const { from, to } = (range ?? {}) as { from?: unknown; to?: unknown };
  const lo = typeof from === "number" ? from : -Infinity;
  const hi = typeof to === "number" ? to : Infinity;
  return bars.filter((b) => b.time >= lo && b.time <= hi);
}

export class ExtensionHost {
  private readonly running = new Map<string, Running>();
  private readonly registered: Registered[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly services: HostServices,
    private readonly parent: HTMLElement = document.body,
    /** The Studio's color tokens, given to panels for styling. */
    private readonly colors: () => Record<string, string> = () => ({}),
  ) {
    window.addEventListener("message", (e) => this.onMessage(e));
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  /** Contributions registered by running extensions. */
  contributions(kind?: Registered["kind"]): Registered[] {
    return this.registered.filter((r) => !kind || r.kind === kind);
  }

  manifest(id: string): Manifest | undefined {
    return this.running.get(id)?.manifest;
  }

  isRunning(id: string): boolean {
    return this.running.has(id);
  }

  /** Starts an extension from its verified module text; resolves when `activate` returned. */
  start(manifest: Manifest, code: string): Promise<void> {
    const id = manifest.extension.id;
    this.stop(id);
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("title", `extension ${id}`);
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.className = "ext-sandbox";
    frame.srcdoc = sandboxDocument(manifest.permissions?.network ?? []);
    let settle!: { resolve: () => void; reject: (e: Error) => void };
    const ready = new Promise<void>((resolve, reject) => (settle = { resolve, reject }));
    const run: Running = {
      manifest,
      frame,
      panels: new Map(),
      calls: new Map(),
      seq: 0,
      code,
      settle,
    };
    this.running.set(id, run);
    this.parent.append(frame);
    const timer = setTimeout(
      () => settle.reject(new Error("the extension did not start")),
      LIMITS.answerMs,
    );
    return ready.finally(() => clearTimeout(timer));
  }

  /**
   * A visible frame for one of the extension's panels: the extension runs again inside it and its
   * provider renders into the frame's body.
   */
  panelFrame(ext: string, panel: string): HTMLIFrameElement | null {
    const run = this.running.get(ext);
    if (!run) return null;
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("title", `${ext} ${panel}`);
    frame.className = "ext-panel-frame";
    frame.srcdoc = sandboxDocument(run.manifest.permissions?.network ?? []);
    run.panels.set(frame, panel);
    return frame;
  }

  /** Forgets a panel frame that will not be shown again. */
  closePanelFrame(ext: string, frame: HTMLIFrameElement): void {
    frame.remove();
    this.running.get(ext)?.panels.delete(frame);
  }

  /** Sends the current colors to every panel (the theme changed). */
  refreshColors(): void {
    for (const run of this.running.values())
      for (const frame of run.panels.keys())
        frame.contentWindow?.postMessage({ t: "colors", colors: this.colors() }, "*");
  }

  /** Lets the extension's `deactivate` finish, for a moment, then removes its sandbox. Only its
   * log lines are still heard. */
  private retire(id: string, frame: HTMLIFrameElement): void {
    const win = frame.contentWindow;
    const done = () => {
      window.removeEventListener("message", hear);
      clearTimeout(timer);
      frame.remove();
    };
    const hear = (e: MessageEvent) => {
      if (e.source !== win) return;
      const m = (e.data ?? {}) as { t?: string; text?: unknown };
      if (m.t === "log") this.log(id, m.text);
      else if (m.t === "deactivated") done();
    };
    const timer = setTimeout(done, LIMITS.deactivateMs);
    window.addEventListener("message", hear);
    win?.postMessage({ t: "deactivate" }, "*");
  }

  private log(id: string, text: unknown): void {
    this.services.log(id, String(text).slice(0, LIMITS.logCharacters));
  }

  stop(id: string): void {
    const run = this.running.get(id);
    if (!run) return;
    this.retire(id, run.frame);
    run.panels.clear();
    for (const c of run.calls.values()) c.reject(new Error("the extension stopped"));
    this.running.delete(id);
    for (let i = this.registered.length - 1; i >= 0; i--)
      if (this.registered[i]!.ext === id) this.registered.splice(i, 1);
    this.changed();
  }

  /** Runs a command, renders a report section or draws an overlay inside the extension. A command
   * may take as long as it needs: the user can be reading the diff it proposed. */
  invoke(
    ext: string,
    kind: "command" | "report" | "overlay",
    id: string,
    args: unknown,
  ): Promise<unknown> {
    const run = this.running.get(ext);
    if (!run) return Promise.reject(new Error(`${ext} is not running`));
    const n = ++run.seq;
    return new Promise((resolve, reject) => {
      const timer =
        kind === "command"
          ? undefined
          : setTimeout(() => {
              run.calls.delete(n);
              reject(new Error(`${ext} did not answer`));
            }, LIMITS.answerMs);
      run.calls.set(n, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      run.frame.contentWindow?.postMessage({ t: "invoke", n, kind, id, args }, "*");
    });
  }

  private find(
    source: MessageEventSource | null,
  ): [string, Running, HTMLIFrameElement | null] | null {
    for (const [id, run] of this.running) {
      if (run.frame.contentWindow === source) return [id, run, null];
      // A panel frame stays in the map while its tab is hidden: showing the tab reloads it.
      for (const frame of run.panels.keys())
        if (frame.contentWindow === source) return [id, run, frame];
    }
    return null;
  }

  private onMessage(e: MessageEvent): void {
    const found = this.find(e.source);
    if (!found) return;
    const [id, run, panel] = found;
    const m = (e.data ?? {}) as Record<string, unknown>;
    if (panel !== null) return this.onPanelMessage(id, run, panel, m);
    const r = run;
    const post = (msg: unknown) => run.frame.contentWindow?.postMessage(msg, "*");
    if (m.t === "loaded")
      post({ t: "init", id, version: run.manifest.extension.version, code: r.code });
    else if (m.t === "ready") r.settle.resolve();
    else if (m.t === "failed") r.settle.reject(new Error(String(m.error)));
    else if (m.t === "log") this.log(id, m.text);
    else if (m.t === "register")
      this.register(id, run.manifest, m.kind as Registered["kind"], String(m.id));
    else if (m.t === "unregister") this.unregister(id, String(m.kind), String(m.id));
    else if (m.t === "result") {
      const c = run.calls.get(Number(m.n));
      run.calls.delete(Number(m.n));
      if (m.ok) c?.resolve(m.value);
      else c?.reject(new Error(String(m.error)));
    } else if (m.t === "call") {
      this.answer(id, run.manifest, String(m.method), m.args).then(
        (value) => post({ t: "result", n: m.n, ok: true, value }),
        (err: Error) => post({ t: "result", n: m.n, ok: false, error: err.message }),
      );
    }
  }

  /** Panel frames get the module and their panel id; they may call data and editor APIs. */
  private onPanelMessage(
    id: string,
    run: Running,
    frame: HTMLIFrameElement,
    m: Record<string, unknown>,
  ): void {
    const panel = run.panels.get(frame)!;
    const win = frame.contentWindow;
    if (!win) return;
    if (m.t === "loaded") {
      const v = run.manifest.extension.version;
      win.postMessage(
        { t: "init", id, version: v, code: run.code, panel, colors: this.colors() },
        "*",
      );
    } else if (m.t === "log") this.log(id, m.text);
    else if (m.t === "failed") this.services.log(id, `panel ${panel}: ${String(m.error)}`);
    else if (m.t === "call")
      this.answer(id, run.manifest, String(m.method), m.args).then(
        (value) => win.postMessage({ t: "result", n: m.n, ok: true, value }, "*"),
        (err: Error) =>
          win.postMessage({ t: "result", n: m.n, ok: false, error: err.message }, "*"),
      );
  }

  private register(ext: string, manifest: Manifest, kind: Registered["kind"], id: string): void {
    const key = KIND_KEY[kind];
    const declared = key && manifest.contributes[key]?.find((c) => c.id === id);
    if (!declared) {
      this.services.log(ext, `PermissionDenied: ${kind} "${id}" is not declared in the manifest`);
      return;
    }
    this.unregister(ext, kind, id);
    this.registered.push({ ext, kind, id, title: declared.title });
    this.changed();
  }

  private unregister(ext: string, kind: string, id: string): void {
    const i = this.registered.findIndex((r) => r.ext === ext && r.kind === kind && r.id === id);
    if (i >= 0) this.registered.splice(i, 1);
    this.changed();
  }

  private async answer(ext: string, m: Manifest, method: string, args: unknown): Promise<unknown> {
    const p = m.permissions ?? {};
    const deny = (what: string) => {
      throw new Error(`PermissionDenied: ${what}`);
    };
    const reads = p.data?.read ?? [];
    switch (method) {
      case "candles":
        if (!reads.includes("candles")) deny("data.read candles");
        return inRange(this.services.candles(), args);
      case "series":
        if (!reads.includes("series")) deny("data.read series");
        return this.services.series();
      case "activeText":
        if (!p.editor?.read) deny("editor.read");
        return this.services.activeText();
      case "proposeEdit": {
        if (!p.editor?.propose) deny("editor.propose");
        const e = (args ?? {}) as { old?: unknown; new?: unknown; reason?: unknown };
        if (typeof e.old !== "string" || typeof e.new !== "string") deny("a malformed edit");
        return this.services.proposeEdit(ext, {
          old: e.old as string,
          new: e.new as string,
          reason: String(e.reason ?? ""),
        });
      }
      default:
        return deny(method);
    }
  }
}
