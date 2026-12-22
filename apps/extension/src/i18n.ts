// Interface text. The language is the one chosen in Lens, else the first browser language Lens
// has, else English (the rule every TradeGlot surface follows).
import { en, type MessageKey } from "./i18n/en";
import { vi } from "./i18n/vi";

export type Lang = "en" | "vi";
export type { MessageKey };
export type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

const tables: Record<Lang, Record<MessageKey, string>> = { en, vi };

export function pickLang(saved: Lang | null, languages: readonly string[]): Lang {
  if (saved) return saved;
  for (const tag of languages) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "en" || base === "vi") return base;
  }
  return "en";
}

export function makeT(lang: Lang): T {
  return (key, vars = {}) =>
    tables[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}
