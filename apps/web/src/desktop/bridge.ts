// The desktop app (apps/desktop) shows this same page in the system's web view and answers a few
// commands a browser page has no way to do. `desktop()` is null everywhere else. The shell grants the
// commands to this page's origin only; none of them can trade or read an account.
import { accountApi } from "../account/api";

export interface DesktopFacts {
  version: string;
  os: string;
  /** Folder that holds the projects, shown to the person. */
  folder: string;
}
type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

export interface DiskFiles {
  files: { path: string; content: string }[];
  skipped: string[];
}

export interface Desktop extends DesktopFacts {
  signIn(lang: string): Promise<{ code: string; verifier: string }>;
  load(project: string): Promise<DiskFiles>;
  write(project: string, path: string, content: string): Promise<void>;
  remove(project: string, path: string): Promise<void>;
  showFolder(project: string): Promise<void>;
  notify(title: string, body: string): Promise<void>;
  openInBrowser(): Promise<void>;
}

interface Shell {
  __GLOT_DESKTOP__?: DesktopFacts;
  __TAURI_INTERNALS__?: { invoke: Invoke };
}

export function desktop(win: Shell = globalThis as Shell): Desktop | null {
  const facts = win.__GLOT_DESKTOP__;
  const tauri = win.__TAURI_INTERNALS__;
  if (!facts || !tauri) return null;
  const call = <T>(command: string, args?: Record<string, unknown>) =>
    tauri.invoke(command, args) as Promise<T>;
  return {
    version: facts.version,
    os: facts.os,
    folder: facts.folder,
    signIn: (lang) => call("sign_in", { lang }),
    load: (project) => call("project_load", { project }),
    write: (project, path, content) => call("project_write", { project, path, content }),
    remove: (project, path) => call("project_remove", { project, path }),
    showFolder: (project) => call("project_show", { project }),
    notify: (title, body) => call("notify", { title, body }),
    openInBrowser: () => call("open_in_browser"),
  };
}

export type DesktopSignIn = "ok" | "cancelled" | "expired" | "failed";

/** Signs in through the person's own browser, then swaps the one-use code for this app's session. */
export async function desktopSignIn(app: Desktop, lang: string): Promise<DesktopSignIn> {
  let answer: { code: string; verifier: string };
  try {
    answer = await app.signIn(lang);
  } catch (e) {
    // The shell rejects with a word: "cancelled", "replaced" (a newer press took over), "timeout".
    if (e === "cancelled" || e === "replaced") return "cancelled";
    return e === "timeout" ? "expired" : "failed";
  }
  return accountApi("auth/desktop/finish", { method: "POST", body: answer }).then(
    () => "ok" as const,
    () => "failed" as const,
  );
}
