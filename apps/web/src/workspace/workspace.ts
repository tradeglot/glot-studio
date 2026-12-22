// The open project: files in memory, persisted to the browser store and mirrored to the
// engine with `workspace/files.changed` (G1 shape).
import type { EngineClient } from "@glot-studio/engine-client";
import type { FileStore } from "./store";
import { SAMPLE_BARS_PATH, sampleBarsCsv } from "./sample-data";
import { STARTER_FILES } from "./templates";

type Listener = () => void;

export class Workspace {
  readonly files = new Map<string, string>();
  active: string | null = null;
  private listeners: Listener[] = [];
  private editListeners: ((path: string) => void)[] = [];
  private saveErrorListeners: ((reason: string) => void)[] = [];
  private saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    readonly root: string,
    private readonly store: FileStore,
    private readonly engine: EngineClient | null,
  ) {}

  /** Loads files from the store; a new project gets the starter files (or `seed`, a shared link). */
  async load(seed?: { files: Record<string, string>; active: string | null }): Promise<void> {
    let paths = await this.store.list();
    if (paths.length === 0) {
      for (const [p, c] of Object.entries(seed?.files ?? STARTER_FILES))
        await this.store.write(p, c);
      await this.store.write(SAMPLE_BARS_PATH, sampleBarsCsv());
      paths = await this.store.list();
    }
    for (const p of paths) this.files.set(p, await this.store.read(p));
    this.active = seed?.active ?? paths.find((p) => p.endsWith(".glot")) ?? paths[0] ?? null;
    if (this.engine) {
      await this.engine.openWorkspace(this.root);
      await this.engine.filesChanged([...this.files].map(([path, content]) => ({ path, content })));
    }
    this.emit();
  }

  get storeKind(): FileStore["kind"] {
    return this.store.kind;
  }

  onChange(l: Listener): void {
    this.listeners.push(l);
  }

  /** Called after each edit of a file's content (not on open, create or delete). */
  onEdit(l: (path: string) => void): void {
    this.editListeners.push(l);
  }

  /** Called when an edit could not be written to the store (a full or read-only disk). */
  onSaveError(l: (reason: string) => void): void {
    this.saveErrorListeners.push(l);
  }

  /** Takes in files another program changed or deleted; the store has them already. */
  async takeOutside(changed: ReadonlyMap<string, string>, gone: string[]): Promise<void> {
    for (const [path, content] of changed) this.files.set(path, content);
    for (const path of gone) this.files.delete(path);
    if (this.active && !this.files.has(this.active)) {
      this.active = [...this.files.keys()][0] ?? null;
    }
    await this.engine?.filesChanged([
      ...[...changed].map(([path, content]) => ({ path, content })),
      ...gone.map((path) => ({ path, deleted: true as const })),
    ]);
    this.emit();
    for (const path of changed.keys()) for (const l of this.editListeners) l(path);
  }

  open(path: string): void {
    if (!this.files.has(path) || this.active === path) return;
    this.active = path;
    this.emit();
  }

  /** Adds a file; `open = false` keeps the current file active (imported data). */
  async create(path: string, content: string, open = true): Promise<string> {
    const clean = normalize(path);
    if (!clean) throw new Error("invalid file name");
    if (this.files.has(clean)) throw new Error(`${clean} already exists`);
    this.files.set(clean, content);
    if (open || !this.active) this.active = clean;
    await this.store.write(clean, content);
    await this.engine?.filesChanged([{ path: clean, content }]);
    this.emit();
    return clean;
  }

  async remove(path: string): Promise<void> {
    if (!this.files.delete(path)) return;
    await this.store.remove(path);
    await this.engine?.filesChanged([{ path, deleted: true }]);
    if (this.active === path) this.active = [...this.files.keys()][0] ?? null;
    this.emit();
  }

  /** Called on every edit; the engine copy updates now, the store a moment later. */
  update(path: string, content: string): void {
    if (this.files.get(path) === content) return;
    this.files.set(path, content);
    void this.engine?.filesChanged([{ path, content }]).catch(() => undefined);
    clearTimeout(this.saveTimers.get(path));
    this.saveTimers.set(
      path,
      setTimeout(
        () =>
          void this.store.write(path, content).catch((e: unknown) => {
            const reason = e instanceof Error ? e.message : String(e);
            for (const l of this.saveErrorListeners) l(reason);
          }),
        300,
      ),
    );
    for (const l of this.editListeners) l(path);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}

/** Keeps project-relative POSIX paths: no leading slash, no `..`, no empty segments. */
export function normalize(path: string): string | null {
  const parts = path.trim().replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === "." || p === "..")) return null;
  return parts.join("/");
}
