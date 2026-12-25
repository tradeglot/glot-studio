// Search over the extensions list.
import type { Contribution, Manifest } from "./manifest";

export const KINDS = ["panels", "commands", "chartOverlays", "reportSections", "themes"] as const;
export type Kind = (typeof KINDS)[number];

/** Everything an extension adds to the Studio, in a fixed order. */
export function contributionList(m: Manifest): { kind: Kind; item: Contribution }[] {
  return KINDS.flatMap((kind) => (m.contributes?.[kind] ?? []).map((item) => ({ kind, item })));
}

const plain = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();

/** True when every word of `query` is in the extension's texts or in what it adds; accents do not
 * matter. `kindName` gives the word people see for a kind, so "theme" finds every theme. */
export function matchesQuery(m: Manifest, query: string, kindName: (k: Kind) => string): boolean {
  const { name, id, publisher, description } = m.extension;
  const adds = contributionList(m).flatMap(({ kind, item }) => [kindName(kind), item.title]);
  const text = plain([name, id, publisher, description, ...adds].join(" "));
  return plain(query)
    .split(/\s+/)
    .every((w) => text.includes(w));
}
