// Sentences a person gives to improve Glot, in any language, and judging those of others. What is sent is what
// the person typed on this page and nothing else; the server closes it with one setting.
import { accountApi } from "../account/api";

/** The version of the consent words in `give.consent`. The page stays closed while the server asks for another. */
export const CONSENT = "2027-01-draft";

export interface Phrase {
  id: string;
  lang: string;
  text: string;
  state: "waiting" | "approved" | "refused";
}
export interface LanguageCount {
  code: string;
  sentences: number;
  approved: number;
  supported: boolean;
  ready: boolean;
}
export interface Phrases {
  open: boolean;
  consent: string;
  points: { sentence: number; rating: number };
  mine: Phrase[];
  languages: LanguageCount[];
}
export type Answer = "natural" | "odd" | "not_this_language";
export interface Draft {
  lang: string;
  text: string;
  meant: string;
  open: boolean;
}

const PATH = "account/local/phrases";
export const readPhrases = () => accountApi<Phrases>(PATH);
export const isOpen = (p: Phrases): boolean => p.open && p.consent === CONSENT;
export const givingOpen = (): Promise<boolean> => readPhrases().then(isOpen, () => false);
export const givePhrase = (d: Draft) =>
  accountApi<{ supported: boolean }>(PATH, { method: "POST", body: { ...d, consent: CONSENT } });
export const takeBack = (id: string) => accountApi(`${PATH}/${id}`, { method: "DELETE" });
export const toRate = (lang: string) =>
  accountApi<{ id: string; text: string }[]>(`${PATH}/to-rate/${encodeURIComponent(lang)}`);
export const rate = (id: string, answer: Answer) =>
  accountApi(`${PATH}/${id}/rating`, { method: "POST", body: { answer } });

/** Languages offered while typing: those with a two-letter code, and larger ones without. Others work by their code. */
const CODES = (
  "af am ar as az be bg bn bo bs ca cs cy da de el en eo es et eu fa fi fr ga gl gu ha he hi hr ht hu hy id ig is " +
  "it ja jv ka kk km kn ko ku ky lb lo lt lv mg mi mk ml mn mr ms mt my ne nl no ny or pa pl ps pt qu ro ru rw sa " +
  "sd si sk sl sm sn so sq sr st su sv sw ta te tg th ti tk tl tr tt ug uk ur uz vi wo xh yi yo zh zu " +
  "ace ban bho bik ceb ckb hil hmn ilo kab mad mai min nan pam sat shn wuu yue"
).split(" ");

const nameIn = (where: string, code: string): string | undefined => {
  try {
    return new Intl.DisplayNames([where], { type: "language", fallback: "none" }).of(code);
  } catch {
    return undefined;
  }
};
/** The language in its own words, then in the reader's; a rare one may only have its code. */
export function languageName(code: string, reader: string): string {
  const own = nameIn(code, code);
  const read = nameIn(reader, code);
  return own && read && own.toLowerCase() !== read.toLowerCase()
    ? `${own} (${read})`
    : (read ?? own ?? code);
}
export const languageChoices = (reader: string): string[] =>
  CODES.map((c) => languageName(c, reader));

/** What a person typed as a language: a name in the list, a name in several languages, or a code. */
export function codeFor(typed: string, reader: string): string {
  const want = typed.trim().toLowerCase();
  const names = (c: string) => [
    languageName(c, reader),
    nameIn(c, c),
    nameIn(reader, c),
    nameIn("en", c),
  ];
  return CODES.find((c) => names(c).some((n) => n?.toLowerCase() === want)) ?? typed.trim();
}
