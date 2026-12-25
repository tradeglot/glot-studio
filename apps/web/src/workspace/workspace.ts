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
  private renameListeners: ((from: string, to: string) => void)[] = [];
  private savingListeners: Listener[] = [];
  private saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private writing = 0;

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

  /** Called after a file got a new name, before `onChange`: keep what is stored by path. */
  onRename(l: (from: string, to: string) => void): void {
    this.renameListeners.push(l);
  }

  /** Called when edits start or finish being written to the store (see `saving`). */
  onSaving(l: Listener): void {
    this.savingListeners.push(l);
  }

  /** An edit is not in the store yet. */
  get saving(): boolean {
    return this.saveTimers.size > 0 || this.writing > 0;
  }

  /** Writes waiting edits now (Ctrl/Cmd+S). */
  async flush(): Promise<void> {
    await Promise.all([...this.saveTimers.keys()].map((p) => this.save(p)));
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

  /** Gives a file a new path; it keeps its place in the list and stays open. */
  async rename(from: string, to: string): Promise<string> {
    const clean = normalize(to);
    const content = this.files.get(from);
    if (!clean || content === undefined) throw new Error("invalid file name");
    if (clean === from) return from;
    if (nameTaken(this.files.keys(), clean, from)) throw new Error(`${clean} already exists`);
    this.dropSave(from);
    // The new file is written first, so a full disk cannot lose the text. Only a change of
    // upper and lower case goes the other way: on many disks both names are one file.
    const sameFile = clean.toLowerCase() === from.toLowerCase();
    if (sameFile) await this.store.remove(from);
    await this.store.write(clean, content);
    if (!sameFile) await this.store.remove(from);
    // Typing may have gone on while the store worked.
    const latest = this.files.get(from) ?? content;
    this.dropSave(from);
    const entries = [...this.files].map(([p, c]) => [p === from ? clean : p, c] as const);
    this.files.clear();
    for (const [p, c] of entries) this.files.set(p, c);
    if (this.active === from) this.active = clean;
    if (latest !== content) this.scheduleSave(clean);
    // Sent first, awaited last: the editor must take the new name before anyone types again.
    const sent = this.engine?.filesChanged([
      { path: from, deleted: true },
      { path: clean, content: latest },
    ]);
    for (const l of this.renameListeners) l(from, clean);
    this.emit();
    await sent;
    return clean;
  }

  async remove(path: string): Promise<void> {
    if (!this.files.delete(path)) return;
    this.dropSave(path);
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
    this.scheduleSave(path);
    for (const l of this.editListeners) l(path);
  }

  private scheduleSave(path: string): void {
    clearTimeout(this.saveTimers.get(path));
    this.saveTimers.set(
      path,
      setTimeout(() => void this.save(path), 300),
    );
    this.emitSaving();
  }

  private dropSave(path: string): void {
    clearTimeout(this.saveTimers.get(path));
    this.saveTimers.delete(path);
    this.emitSaving();
  }

  private async save(path: string): Promise<void> {
    clearTimeout(this.saveTimers.get(path));
    this.saveTimers.delete(path);
    const content = this.files.get(path);
    if (content === undefined) return this.emitSaving();
    this.writing++;
    try {
      await this.store.write(path, content);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      for (const l of this.saveErrorListeners) l(reason);
    } finally {
      this.writing--;
      this.emitSaving();
    }
  }

  private emitSaving(): void {
    for (const l of this.savingListeners) l();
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

/** Another file has this name already; names that differ only in case are one file on many disks. */
export function nameTaken(files: Iterable<string>, path: string, except?: string): boolean {
  const low = path.toLowerCase();
  for (const f of files) if (f !== except && f.toLowerCase() === low) return true;
  return false;
}
