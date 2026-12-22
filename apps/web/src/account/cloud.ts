// Cloud save (opt-in): copies this browser's project to the TradeGlot ID account, or replaces
// it with the copy saved there. The cloud id and last known version are kept in this browser,
// so a save from an older copy is refused (409) instead of overwriting another device's work.
import type { Workspace } from "../workspace/workspace";
import { accountApi } from "./api";

const KEY = "tg_cloud_project";

interface Link {
  id: string;
  version: number;
}

function readLink(): Link | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Link | null;
    return v && typeof v.id === "string" ? v : null;
  } catch {
    return null;
  }
}
function writeLink(l: Link): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    // storage blocked: the next save starts a new cloud copy
  }
}

const newId = () => `p-${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

/** Saves the open project; returns the new version. Throws AccountError("conflict") when stale. */
export async function saveToCloud(ws: Workspace, name: string): Promise<number> {
  const link = readLink() ?? { id: newId(), version: 0 };
  const r = await accountApi<{ version: number }>(`account/projects/${link.id}`, {
    method: "PUT",
    body: { name, files: Object.fromEntries(ws.files), baseVersion: link.version },
  });
  writeLink({ id: link.id, version: r.version });
  return r.version;
}

/** Replaces the open project's files with a cloud copy and links this browser to it. */
export async function openFromCloud(ws: Workspace, id: string): Promise<void> {
  const p = await accountApi<{ id: string; version: number; files: Record<string, string> }>(
    `account/projects/${id}`,
  );
  for (const path of [...ws.files.keys()]) if (!(path in p.files)) await ws.remove(path);
  for (const [path, content] of Object.entries(p.files)) {
    if (ws.files.has(path)) ws.update(path, content);
    else await ws.create(path, content, false);
  }
  writeLink({ id: p.id, version: p.version });
}

export const deleteFromCloud = (id: string) =>
  accountApi(`account/projects/${id}`, { method: "DELETE" });
export const linkedCloudId = (): string | null => readLink()?.id ?? null;
