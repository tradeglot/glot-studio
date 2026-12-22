// The language rule shared by every TradeGlot surface (TradeGlot ID `language.mjs`), as pure functions.
export type Lang = "en" | "vi";
const HAS: readonly string[] = ["en", "vi"];

const base = (tag: string) => String(tag).trim().toLowerCase().split(/[-_]/)[0] ?? "";

/** Saved choice, else the first browser language the Studio has, else the country hint, else English. */
export function pickLang(p: {
  saved?: string | null;
  languages?: readonly string[];
  country?: string | null;
}): Lang {
  if (p.saved === "en" || p.saved === "vi") return p.saved;
  for (const tag of p.languages ?? []) {
    const b = base(tag);
    if (HAS.includes(b)) return b as Lang;
  }
  return String(p.country ?? "").toUpperCase() === "VN" ? "vi" : "en";
}

/** The Studio language in the tg_lang cookie that tradeglot.com pages share, or null. */
export function readLangCookie(cookie: string): Lang | null {
  for (const part of cookie.split(";")) {
    const [k, v] = part.trim().split("=");
    if (k === "tg_lang" && (v === "en" || v === "vi")) return v;
  }
  return null;
}

/** Set-cookie text for every tradeglot.com page; this host only elsewhere (localhost, previews). */
export function langCookie(lang: Lang, hostname: string): string {
  const domain = /(^|\.)tradeglot\.com$/.test(hostname) ? "; Domain=.tradeglot.com" : "";
  return `tg_lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax; Secure${domain}`;
}

/**
 * What to do with the account's language at start. account: users.lang (null = none), current: the
 * language in use, explicit: true when this browser holds an explicit choice.
 * { apply } takes the account's; { push } saves this browser's choice to an empty account; {} nothing.
 */
export function accountStep(
  account: string | null | undefined,
  current: Lang,
  explicit: boolean,
): { apply?: Lang; push?: Lang } {
  if (account === "en" || account === "vi") return account === current ? {} : { apply: account };
  return explicit ? { push: current } : {};
}
