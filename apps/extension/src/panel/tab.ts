// The tab beside the panel: its address and title, which Chrome shows Lens only for sites the
// person allowed or after a click on the Lens button.
import { SITES, readPage, type Site } from "../sites";
import type { TabGranted } from "../messages";

export type PageView = ReturnType<typeof readPage>;

/** `?tab=<id>` pins the panel to one tab, for tests that open it as a page. */
const pinned = Number(new URLSearchParams(location.search).get("tab")) || null;

async function currentTab(): Promise<chrome.tabs.Tab | undefined> {
  if (pinned) return chrome.tabs.get(pinned);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/** Calls back with the page now and after every change of tab, address or title. */
export function watchPage(onPage: (p: PageView) => void): () => Promise<void> {
  let latest = 0;
  const read = async () => {
    const turn = ++latest;
    const tab = await currentTab().catch(() => undefined);
    if (turn === latest) onPage(tab?.url ? readPage(tab.url, tab.title ?? "") : null);
  };
  chrome.tabs.onActivated.addListener(() => void read());
  chrome.tabs.onUpdated.addListener((_id, change, tab) => {
    if (tab.active || tab.id === pinned)
      if (change.url || change.title || change.status) void read();
  });
  chrome.permissions.onAdded.addListener(() => void read());
  chrome.permissions.onRemoved.addListener(() => void read());
  chrome.runtime.onMessage.addListener((m: TabGranted) => {
    if (m.type === "tab/granted") void read();
  });
  void read();
  return read;
}

export const isAllowed = (s: Site): Promise<boolean> =>
  chrome.permissions.contains({ origins: [s.origin] });

export const allow = (s: Site): Promise<boolean> =>
  chrome.permissions.request({ origins: [s.origin] });

export const disallow = (s: Site): Promise<boolean> =>
  chrome.permissions.remove({ origins: [s.origin] });

export const siteNames = (): string => SITES.map((s) => s.name).join(", ");
