// Project files in a folder on this computer (desktop app). Other programs may change the same
// files, so the store remembers what it last read or wrote and can tell what changed outside.
import type { FileStore } from "../workspace/store";
import type { Desktop } from "./bridge";

export interface OutsideChanges {
  changed: Map<string, string>;
  gone: string[];
}

export class DiskStore implements FileStore {
  readonly kind = "disk";
  private last = new Map<string, string>();

  constructor(
    private readonly app: Pick<Desktop, "load" | "write" | "remove">,
    private readonly project: string,
  ) {}

  async list(): Promise<string[]> {
    const { files } = await this.app.load(this.project);
    this.last = new Map(files.map((f) => [f.path, f.content]));
    return [...this.last.keys()].sort();
  }

  async read(path: string): Promise<string> {
    const v = this.last.get(path);
    if (v === undefined) throw new Error(`${path} not found`);
    return v;
  }

  async write(path: string, content: string): Promise<void> {
    await this.app.write(this.project, path, content);
    this.last.set(path, content);
  }

  async remove(path: string): Promise<void> {
    await this.app.remove(this.project, path);
    this.last.delete(path);
  }

  /**
   * What other programs changed since the last look, compared with the files open here. A file with
   * an edit that is not saved yet is left out: that edit is about to be written.
   */
  async outside(open: ReadonlyMap<string, string>): Promise<OutsideChanges> {
    const before = new Map(this.last);
    const { files, skipped } = await this.app.load(this.project);
    const out: OutsideChanges = { changed: new Map(), gone: [] };
    const now = new Set([...files.map((f) => f.path), ...skipped]);
    for (const { path, content } of files) {
      if (open.get(path) !== before.get(path)) continue;
      if (before.get(path) !== content) out.changed.set(path, content);
      this.last.set(path, content);
    }
    for (const [path, content] of before) {
      if (now.has(path) || open.get(path) !== content) continue;
      out.gone.push(path);
      this.last.delete(path);
    }
    return out;
  }
}
