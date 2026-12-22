// TradeGlot ID in the Studio. Signing in is optional: it raises the free AI quota
// from the per-address limit to the account limit. The session cookie is HttpOnly, so this code
// never sees it; it only asks the Studio's own `/api/me` who is signed in.
export interface AccountUser {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  tier: string;
  /** Interface language saved on the account ("en", "vi", ...); null = follow the device. */
  lang?: string | null;
}

export interface AccountState {
  user: AccountUser | null;
  /** Sign-in providers this deployment offers; empty when accounts are off. */
  providers: string[];
  /** Every sign-in method: the providers plus "passkey" and, when enabled, "email". */
  methods: string[];
  /** Origin of the TradeGlot ID service, e.g. https://id.tradeglot.com. */
  signInOrigin: string | null;
  /** Free AI requests a day by tier, as the Studio's server counts them. */
  aiLimits: { anon: number; free: number };
  /** Two-letter country of the network (Cloudflare), a language hint only; null when unknown. */
  countryHint?: string | null;
}

export const ACCOUNTS_OFF: AccountState = {
  user: null,
  providers: [],
  methods: [],
  signInOrigin: null,
  aiLimits: { anon: 10, free: 20 },
};

/** Asks the Studio's server who is signed in; accounts count as off when anything fails. */
export async function loadAccount(fetcher: typeof fetch = fetch): Promise<AccountState> {
  try {
    const r = await fetcher("/api/me", { credentials: "same-origin" });
    if (!r.ok) return ACCOUNTS_OFF;
    const body = (await r.json()) as Partial<AccountState>;
    return {
      user: body.user ?? null,
      providers: Array.isArray(body.providers) ? body.providers : [],
      methods: Array.isArray(body.methods) ? body.methods : [],
      signInOrigin: typeof body.signInOrigin === "string" ? body.signInOrigin : null,
      aiLimits: { ...ACCOUNTS_OFF.aiLimits, ...body.aiLimits },
      countryHint: typeof body.countryHint === "string" ? body.countryHint : null,
    };
  } catch {
    return ACCOUNTS_OFF;
  }
}

/** The page to come back to after sign-in: this page without a previous `signin` result. */
export function returnUrl(href: string): string {
  const u = new URL(href);
  u.searchParams.delete("signin");
  u.searchParams.delete("link");
  return u.toString();
}

export function signInUrl(state: AccountState, provider: string, href: string): string | null {
  if (!state.signInOrigin || !state.providers.includes(provider)) return null;
  const u = new URL(`/auth/${provider}/start`, state.signInOrigin);
  u.searchParams.set("return", returnUrl(href));
  return u.toString();
}

export async function signOut(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    return (await fetcher("/api/auth/sign-out", { method: "POST", credentials: "same-origin" })).ok;
  } catch {
    return false;
  }
}

export type SignInResult =
  "ok" | "cancelled" | "failed" | "email_in_use" | "expired" | "linked" | "already" | "taken";

const RESULTS: SignInResult[] = [
  "ok",
  "cancelled",
  "failed",
  "email_in_use",
  "expired",
  "linked",
  "already",
  "taken",
];

/** Reads `?signin=` or `?link=` left by TradeGlot ID and removes it from the address bar. */
export function takeSignInResult(
  loc: Location = location,
  hist: History = history,
): SignInResult | null {
  const u = new URL(loc.href);
  const v = u.searchParams.get("signin") ?? u.searchParams.get("link");
  if (!v) return null;
  u.searchParams.delete("signin");
  u.searchParams.delete("link");
  hist.replaceState(hist.state, "", u.toString());
  return RESULTS.find((r) => r === v) ?? "failed";
}

/** Short label for the header: display name, else the email's local part. */
export function userLabel(user: AccountUser): string {
  return user.displayName?.trim() || user.email?.split("@")[0] || "Account";
}
