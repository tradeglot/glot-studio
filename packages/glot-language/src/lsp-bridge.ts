// Connects Monaco to glot-lsp running inside the engine (`lsp/message` envelope,
// Engine Protocol §4). Full-text sync, diagnostics to markers, completion, hover; definition,
// references, rename, formatting and quick fixes come from `lsp-edit.ts`.
import type * as Monaco from "monaco-editor";
import {
  hoverMarkdown,
  toLspPosition,
  toMarker,
  toMonacoCompletionKind,
  type LspDiagnostic,
  type MarkerData,
} from "./convert";
import { registerEditing, type EditingText } from "./lsp-edit";
import { LANGUAGE_ID } from "./monarch";

/** Sends one LSP message, returns what the server sent back (response first, then notifications). */
export type LspSend = (message: unknown) => Promise<unknown[]>;

export interface DiagnosticsEvent {
  uri: string;
  markers: MarkerData[];
}

type LspReply = {
  id?: number;
  result?: unknown;
  error?: { message?: string };
  method?: string;
  params?: unknown;
};

export const MARKER_OWNER = "glot";

export class LspBridge {
  private nextId = 1;
  private versions = new Map<string, number>();
  private disposables: Monaco.IDisposable[] = [];
  private listeners: ((e: DiagnosticsEvent) => void)[] = [];
  /** Changes are sent in order; each waits for the previous one. */
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly monaco: typeof Monaco,
    private readonly send: LspSend,
    private readonly text?: EditingText,
    /** Wording of a marker shown in the editor; listeners always get the engine's own text. */
    private readonly present: (m: MarkerData) => MarkerData = (m) => m,
  ) {}

  async start(): Promise<void> {
    await this.request("initialize", { processId: null, rootUri: null, capabilities: {} });
    await this.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    const m = this.monaco;
    for (const model of m.editor.getModels()) this.attach(model);
    this.disposables.push(
      m.editor.onDidCreateModel((model) => this.attach(model)),
      m.editor.onWillDisposeModel((model) => this.detach(model)),
      m.languages.registerCompletionItemProvider(LANGUAGE_ID, {
        triggerCharacters: ["."],
        provideCompletionItems: (model, position) => this.completion(model, position),
      }),
      m.languages.registerHoverProvider(LANGUAGE_ID, {
        provideHover: (model, position) => this.hover(model, position),
      }),
      ...registerEditing(m, (method, params) => this.ask(method, params), this.text),
    );
  }

  onDiagnostics(listener: (e: DiagnosticsEvent) => void): void {
    this.listeners.push(listener);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }

  private attach(model: Monaco.editor.ITextModel): void {
    if (model.getLanguageId() !== LANGUAGE_ID) return;
    const uri = model.uri.toString();
    this.versions.set(uri, 1);
    this.enqueue({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: {
        textDocument: { uri, languageId: LANGUAGE_ID, version: 1, text: model.getValue() },
      },
    });
    const sub = model.onDidChangeContent(() => {
      const version = (this.versions.get(uri) ?? 1) + 1;
      this.versions.set(uri, version);
      this.enqueue({
        jsonrpc: "2.0",
        method: "textDocument/didChange",
        params: { textDocument: { uri, version }, contentChanges: [{ text: model.getValue() }] },
      });
    });
    this.disposables.push(sub);
  }

  private detach(model: Monaco.editor.ITextModel): void {
    const uri = model.uri.toString();
    if (!this.versions.delete(uri)) return;
    this.enqueue({
      jsonrpc: "2.0",
      method: "textDocument/didClose",
      params: { textDocument: { uri } },
    });
    for (const l of this.listeners) l({ uri, markers: [] });
  }

  private enqueue(message: unknown): void {
    this.chain = this.chain
      .then(() => this.send(message))
      .then((out) => this.handleIncoming(out))
      .catch(() => undefined);
  }

  private async request(method: string, params: unknown): Promise<unknown> {
    return (await this.ask(method, params)).result ?? null;
  }

  private async ask(
    method: string,
    params: unknown,
  ): Promise<{ result?: unknown; error?: string }> {
    const id = this.nextId++;
    await this.chain;
    const out = (await this.send({ jsonrpc: "2.0", id, method, params })) as LspReply[];
    this.handleIncoming(out);
    const reply = out.find((m) => m.id === id);
    return reply?.error
      ? { error: reply.error.message ?? "error" }
      : { result: reply?.result ?? null };
  }

  private handleIncoming(out: unknown[]): void {
    for (const msg of out as LspReply[]) {
      if (msg.method !== "textDocument/publishDiagnostics") continue;
      const p = msg.params as { uri: string; diagnostics: LspDiagnostic[] };
      const model = this.monaco.editor.getModel(this.monaco.Uri.parse(p.uri));
      const markers = p.diagnostics.map(toMarker);
      if (model) this.monaco.editor.setModelMarkers(model, MARKER_OWNER, markers.map(this.present));
      for (const l of this.listeners) l({ uri: p.uri, markers });
    }
  }

  private async completion(
    model: Monaco.editor.ITextModel,
    position: Monaco.Position,
  ): Promise<Monaco.languages.CompletionList> {
    const result = (await this.request("textDocument/completion", {
      textDocument: { uri: model.uri.toString() },
      position: toLspPosition(position),
    })) as { items?: { label: string; kind?: number; detail?: string; documentation?: string }[] };
    // Dotted names (`ta.sma`) replace the whole dotted word before the cursor.
    const line = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
    const start = position.column - (/[\w.]*$/.exec(line)?.[0].length ?? 0);
    const range = new this.monaco.Range(
      position.lineNumber,
      start,
      position.lineNumber,
      position.column,
    );
    return {
      suggestions: (result?.items ?? []).map((item) => ({
        label: item.label,
        kind: toMonacoCompletionKind(item.kind),
        detail: item.detail,
        documentation: item.documentation,
        insertText: item.label,
        range,
      })),
    };
  }

  private async hover(
    model: Monaco.editor.ITextModel,
    position: Monaco.Position,
  ): Promise<Monaco.languages.Hover | null> {
    const result = (await this.request("textDocument/hover", {
      textDocument: { uri: model.uri.toString() },
      position: toLspPosition(position),
    })) as { contents?: unknown } | null;
    const parts = hoverMarkdown(result?.contents);
    if (parts.length === 0) return null;
    return { contents: parts.map((value) => ({ value })) };
  }
}
