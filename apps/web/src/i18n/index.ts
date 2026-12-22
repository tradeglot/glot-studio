// Tiny message lookup with {name} placeholders. The language follows the rule every TradeGlot surface
// uses (pick.ts): signed in, the account's language (sync.ts keeps this browser equal to it); else the
// choice saved in this browser or on any tradeglot.com page (tg_lang cookie); else the first browser
// language the Studio has; else the network's country hint; else English.
import { en, type MessageKey } from "./en";
import { vi } from "./vi";
import { pickLang, readLangCookie, langCookie, type Lang } from "./pick";
import { partnerName } from "../partner";

export type { Lang };
const tables: Record<Lang, Record<MessageKey, string>> = { en, vi };
const KEY = "glot-studio.lang";
const HINT_KEY = "glot-studio.countryHint";

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked
  }
}

/** The explicit choice in this browser: the Studio's own, else the tradeglot.com cookie; null = none. */
export function savedLang(): Lang | null {
  const own = stored(KEY);
  if (own === "en" || own === "vi") return own;
  return typeof document !== "undefined" ? readLangCookie(document.cookie) : null;
}

function browserLangs(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

/** The language from the rule, without the account (sync.ts applies the account's). */
export function ruleLang(): Lang {
  return pickLang({ saved: savedLang(), languages: browserLangs(), country: stored(HINT_KEY) });
}

let lang: Lang = ruleLang();

export function getLang(): Lang {
  return lang;
}

/** Saves an explicit choice in this browser and for every tradeglot.com page. */
export function setLang(next: Lang): void {
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // ignore
  }
  if (typeof document !== "undefined" && typeof location !== "undefined") {
    const cookie = langCookie(next, location.hostname);
    if (cookie) document.cookie = cookie;
  }
}

/** Remembers the network's country hint (from /api/me); true when it changes the language. */
export function noteCountryHint(country: string | null | undefined): boolean {
  const cc = typeof country === "string" && /^[A-Z]{2}$/.test(country) ? country : null;
  try {
    if (cc) localStorage.setItem(HINT_KEY, cc);
    else localStorage.removeItem(HINT_KEY);
  } catch {
    return false;
  }
  return ruleLang() !== lang;
}

/** The message in the current language; `{partner}` is the set-up partner's name unless given. */
export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
  const text = tables[lang][key] ?? en[key];
  const all: Record<string, string | number> = { partner: partnerName(), ...vars };
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(all[name] ?? `{${name}}`));
}

export type { MessageKey };
