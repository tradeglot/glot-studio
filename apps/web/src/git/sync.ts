// Project sync with one GitHub repository and branch. The link (repository, branch and the
// blob ids of every file as of the last pull or push) is kept per browser project, so the Studio
// can tell local edits from remote ones: a file changed on both sides is a conflict and is left
// alone. Only text project files are synced (SYNCED), each at most MAX_FILE bytes.
import { blobSha } from "./sha";
import type { Change, RemoteFile } from "./github";

export const SYNCED = /\.(glot|md|json|txt|csv)$/i;
export const MAX_FILE = 1_000_000;

export interface SyncLink {
  owner: string;
  name: string;
  branch: string;
  /** Commit the base ids belong to. */
  commit: string | null;
  /** path -> blob id at the last sync. */
  base: Record<string, string>;
  /** Conflicts from the last pull: path -> the remote blob id, until the user picks a side. */
  pending?: Record<string, string>;
}

const key = (project: string) => `glot-studio.git.${project}`;

export function loadLink(project: string): SyncLink | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(project)) ?? "null") as SyncLink | null;
    return v && v.owner && v.name && v.branch ? { ...v, base: v.base ?? {} } : null;
  } catch {
    return null;
  }
}

export function saveLink(project: string, link: SyncLink | null): void {
  try {
    if (link) localStorage.setItem(key(project), JSON.stringify(link));
    else localStorage.removeItem(key(project));
  } catch {
    // storage unavailable: the link lasts for this page only
  }
}

/** "owner/name", a github.com URL or an SSH remote, as owner and name. */
export function parseRepo(text: string): { owner: string; name: string } | null {
  const m =
    /^(?:https?:\/\/github\.com\/|git@github\.com:)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      text.trim(),
    );
  return m ? { owner: m[1]!, name: m[2]! } : null;
}

export const syncable = (path: string, content: string) =>
  SYNCED.test(path) && content.length <= MAX_FILE;

/** Blob ids of the local files that are synced. */
export async function localIds(files: Map<string, string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [p, c] of files) if (syncable(p, c)) out[p] = await blobSha(c);
  return out;
}

export interface PullPlan {
  /** Changed remotely and untouched here: take the remote text. */
  take: string[];
  /** Deleted remotely and untouched here. */
  remove: string[];
  /** Changed on both sides (or deleted on one, edited on the other): left as they are. */
  conflicts: string[];
}

/** Remote synced files: path -> blob id. */
export function remoteIds(remote: RemoteFile[]): Map<string, string> {
  return new Map(
    remote.filter((f) => SYNCED.test(f.path) && f.size <= MAX_FILE).map((f) => [f.path, f.sha]),
  );
}

export function planPull(
  local: Record<string, string>,
  base: Record<string, string>,
  remote: RemoteFile[],
): PullPlan {
  const plan: PullPlan = { take: [], remove: [], conflicts: [] };
  const theirs = remoteIds(remote);
  for (const [path, sha] of theirs) {
    if (local[path] === sha || base[path] === sha) continue;
    const mineChanged = local[path] !== base[path];
    if (!mineChanged) plan.take.push(path);
    else plan.conflicts.push(path);
  }
  for (const path of Object.keys(base)) {
    if (theirs.has(path) || local[path] === undefined) continue;
    if (local[path] === base[path]) plan.remove.push(path);
    else plan.conflicts.push(path);
  }
  return plan;
}

/** Local changes since the last sync, as commit changes. */
export function planPush(
  files: Map<string, string>,
  local: Record<string, string>,
  base: Record<string, string>,
): Change[] {
  const out: Change[] = [];
  for (const [path, sha] of Object.entries(local))
    if (base[path] !== sha) out.push({ path, content: files.get(path)! });
  for (const path of Object.keys(base)) if (!(path in local)) out.push({ path, content: null });
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
