// Project file storage in the browser. OPFS (origin private file system) when available,
// memory otherwise (private windows, tests); in the desktop app a folder on the computer
// (`desktop/disk-store.ts`). Paths are POSIX-style, relative to the project.

import { desktop } from "../desktop/bridge";
import { DiskStore } from "../desktop/disk-store";

export interface FileStore {
  readonly kind: "opfs" | "memory" | "disk";
  list(): Promise<string[]>;
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
  remove(path: string): Promise<void>;
}

export class MemoryStore implements FileStore {
  readonly kind = "memory";
  private files = new Map<string, string>();
  async list() {
    return [...this.files.keys()].sort();
  }
  async read(path: string) {
    const v = this.files.get(path);
    if (v === undefined) throw new Error(`${path} not found`);
    return v;
  }
  async write(path: string, content: string) {
    this.files.set(path, content);
  }
  async remove(path: string) {
    this.files.delete(path);
  }
}

export class OpfsStore implements FileStore {
  readonly kind = "opfs";
  private constructor(private readonly root: FileSystemDirectoryHandle) {}

  static async open(project: string): Promise<OpfsStore> {
    const top = await navigator.storage.getDirectory();
    const projects = await top.getDirectoryHandle("projects", { create: true });
    return new OpfsStore(await projects.getDirectoryHandle(project, { create: true }));
  }

  async list(): Promise<string[]> {
    const out: string[] = [];
    const walk = async (dir: FileSystemDirectoryHandle, prefix: string) => {
      // entries() is not in every lib.dom version; iterate through the async iterator.
      for await (const [name, handle] of dir as unknown as AsyncIterable<
        [string, FileSystemHandle]
      >) {
        if (handle.kind === "file") out.push(prefix + name);
        else await walk(handle as FileSystemDirectoryHandle, `${prefix}${name}/`);
      }
    };
    await walk(this.root, "");
    return out.sort();
  }

  async read(path: string): Promise<string> {
    const file = await (await this.fileHandle(path, false)).getFile();
    return file.text();
  }

  async write(path: string, content: string): Promise<void> {
    const handle = await this.fileHandle(path, true);
    const w = await handle.createWritable();
    await w.write(content);
    await w.close();
  }

  async remove(path: string): Promise<void> {
    const parts = path.split("/");
    const name = parts.pop()!;
    const dir = await this.dir(parts, false);
    await dir.removeEntry(name);
  }

  private async dir(parts: string[], create: boolean): Promise<FileSystemDirectoryHandle> {
    let d = this.root;
    for (const p of parts) d = await d.getDirectoryHandle(p, { create });
    return d;
  }

  private async fileHandle(path: string, create: boolean): Promise<FileSystemFileHandle> {
    const parts = path.split("/");
    const name = parts.pop()!;
    return (await this.dir(parts, create)).getFileHandle(name, { create });
  }
}

export async function openStore(project: string): Promise<FileStore> {
  const app = desktop();
  if (app) return new DiskStore(app, project);
  try {
    if (typeof navigator !== "undefined" && "getDirectory" in (navigator.storage ?? {})) {
      const s = await OpfsStore.open(project);
      // createWritable is missing in some browsers (Safari workers only): probe it.
      await s.write(".glot-studio-probe", "");
      await s.remove(".glot-studio-probe");
      return s;
    }
  } catch {
    // fall back below
  }
  return new MemoryStore();
}
