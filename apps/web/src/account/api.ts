// Account API on the Studio's own origin (/api/account/*, passed to TradeGlot ID by the preview
// Worker). Every call sends the HttpOnly session cookie; page code never sees the token.
export class AccountError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly body: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

export async function accountApi<T = Record<string, unknown>>(
  path: string,
  init: { method?: string; body?: unknown } = {},
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const r = await fetcher(`/api/${path}`, {
    method: init.method ?? "GET",
    credentials: "same-origin",
    headers: init.body === undefined ? {} : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new AccountError(String(body.error ?? `http_${r.status}`), r.status, body);
  return body as T;
}

export interface SessionInfo {
  id: string;
  label: string;
  createdAt: number;
  expiresAt: number;
  current: boolean;
}
export interface IdentityInfo {
  provider: string;
  createdAt: number;
}
export interface PasskeyInfo {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
}
export interface TokenInfo {
  id: string;
  name: string;
  scopes: string[];
  createdAt: number;
  lastUsedAt: number | null;
}
export interface CloudProject {
  id: string;
  name: string;
  bytes: number;
  version: number;
  updatedAt: number;
}
export interface CloudUsage {
  projects: number;
  bytes: number;
  maxBytes: number;
  maxProjects: number;
  projectMaxBytes: number;
}

export const listSessions = () => accountApi<{ sessions: SessionInfo[] }>("account/sessions");
export const endSession = (id: string) =>
  accountApi(`account/sessions/${id}`, { method: "DELETE" });
export const listIdentities = () =>
  accountApi<{ identities: IdentityInfo[]; passkeys: number }>("account/identities");
export const unlinkIdentity = (p: string) =>
  accountApi(`account/identities/${p}`, { method: "DELETE" });
export const listPasskeys = () => accountApi<{ passkeys: PasskeyInfo[] }>("account/passkeys");
export const removePasskey = (id: string) =>
  accountApi(`account/passkeys/${id}`, { method: "DELETE" });
export const listTokens = () => accountApi<{ tokens: TokenInfo[] }>("account/tokens");
export const createToken = (name: string) =>
  accountApi<{ id: string; token: string }>("account/tokens", { method: "POST", body: { name } });
export const revokeToken = (id: string) => accountApi(`account/tokens/${id}`, { method: "DELETE" });
export const listProjects = () =>
  accountApi<{ projects: CloudProject[]; usage: CloudUsage }>("account/projects");
export const closeAccount = () =>
  accountApi<{ deleteAfter: number }>("account/delete", { method: "POST" });

/** Downloads the account export as a file. */
export async function downloadExport(): Promise<void> {
  const data = await accountApi("account/export");
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: "tradeglot-account.json",
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
