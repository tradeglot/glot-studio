// The code checker's diagnostics in the user's language. The engine reports in English with terms
// from the language specification; every warning it can raise has plain words in
// i18n/*-problems.ts. Errors, and codes this Studio does not know, keep the engine's text.
import { MarkerSeverity, type MarkerData } from "@glot-studio/glot-language";
import { t, type MessageKey } from "../i18n";
import { en } from "../i18n/en";

export interface ProblemText {
  message: string;
  fix: string;
}

const known = (key: string): key is MessageKey => key in en;

/** The criteria a portability score message lists: `risk_sizing (+30): size with ...; ...`. */
function scoreFixes(message: string): string {
  const fixes: string[] = [];
  for (const [, id, n] of message.matchAll(/(\w+) \(\+(\d+)\):/g)) {
    const key = `problems.score.${id}`;
    if (known(key)) fixes.push(t("problems.points", { fix: t(key), n: n ?? "" }));
  }
  return fixes.join("; ");
}

export function explain(m: Pick<MarkerData, "code" | "message">): ProblemText {
  const [message = "", ...rest] = m.message.split("\nFix: ");
  const raw = { message, fix: rest.join(" ") };
  const key = `problems.${m.code}`;
  const fixKey = `${key}.fix`;
  if (!known(key) || !known(fixKey)) return raw;
  if (m.code !== "GLT-W1101") return { message: t(key), fix: t(fixKey) };
  const score = /score (\d+)\/100/.exec(message)?.[1];
  const fixes = scoreFixes(message);
  return score && fixes ? { message: t(key, { score }), fix: t(fixKey, { fixes }) } : raw;
}

/** Text of the box over a squiggle: what kind of problem, what it means, how to fix it. */
export function hoverText(m: MarkerData): string {
  const { message, fix } = explain(m);
  const error = m.severity === MarkerSeverity.Error;
  const lines = [t(error ? "problems.error.hover" : "problems.warning.hover"), message];
  if (fix) lines.push(t("problems.fix", { fix }));
  return lines.join("\n");
}
