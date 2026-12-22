// Pull and push for the linked repository, over a small project interface so the logic can be
// tested without the editor. A push is one commit and only goes on top of the commit the project
// last synced with; otherwise the user pulls first. Conflicts wait for the user to pick a side.
import { GitHubError, type GitHubRepo } from "./github";
import { localIds, planPull, planPush, remoteIds, type SyncLink } from "./sync";

export interface SyncProject {
  files: Map<string, string>;
  /** Replaces or creates a file. */
  write(path: string, text: string): Promise<void>;
  remove(path: string): Promise<void>;
}

export interface PullResult {
  link: SyncLink;
  taken: string[];
  removed: string[];
  conflicts: string[];
}

const EMPTY = "the repository has no commits yet: add a README on GitHub first";

export async function pull(repo: GitHubRepo, link: SyncLink, p: SyncProject): Promise<PullResult> {
  const head = await repo.head(link.branch);
  if (!head) throw new GitHubError(409, EMPTY);
  const remote = await repo.files(head.tree);
  const theirs = remoteIds(remote);
  const plan = planPull(await localIds(p.files), link.base, remote);
  for (const path of plan.take) await p.write(path, await repo.text(theirs.get(path)!));
  for (const path of plan.remove) await p.remove(path);
  const base: Record<string, string> = {};
  const pending: Record<string, string> = {};
  for (const [path, sha] of theirs) base[path] = sha;
  for (const path of plan.conflicts) {
    if (link.base[path] === undefined) delete base[path];
    else base[path] = link.base[path]!;
    pending[path] = theirs.get(path) ?? "";
  }
  return {
    link: { ...link, commit: head.commit, base, pending },
    taken: plan.take,
    removed: plan.remove,
    conflicts: plan.conflicts,
  };
}

/** Settles a conflict: "theirs" takes GitHub's text (or deletion), "mine" keeps the local file. */
export async function resolve(
  repo: GitHubRepo,
  link: SyncLink,
  p: SyncProject,
  path: string,
  side: "mine" | "theirs",
): Promise<SyncLink> {
  const sha = link.pending?.[path];
  if (sha === undefined) return link;
  const base = { ...link.base };
  if (side === "theirs") {
    if (sha) await p.write(path, await repo.text(sha));
    else await p.remove(path);
  }
  if (sha) base[path] = sha;
  else delete base[path];
  const pending = { ...link.pending };
  delete pending[path];
  return { ...link, base, pending };
}

export interface PushResult {
  link: SyncLink;
  pushed: number;
}

export async function push(
  repo: GitHubRepo,
  link: SyncLink,
  p: SyncProject,
  message: string,
): Promise<PushResult> {
  if (Object.keys(link.pending ?? {}).length) throw new GitHubError(409, "conflicts");
  const head = await repo.head(link.branch);
  if (!head) throw new GitHubError(409, EMPTY);
  if (head.commit !== link.commit) throw new GitHubError(409, "behind");
  const local = await localIds(p.files);
  const changes = planPush(p.files, local, link.base);
  if (!changes.length) return { link, pushed: 0 };
  const next = await repo.commit(link.branch, head, changes, message);
  return {
    link: { ...link, commit: next.commit, base: local, pending: {} },
    pushed: changes.length,
  };
}
