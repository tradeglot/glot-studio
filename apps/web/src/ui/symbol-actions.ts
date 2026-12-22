// Actions the Ctrl/Cmd+K symbol search offers under the symbols (`symbol-search.ts`) when the
// query holds an action word ("btc watch", "vàng cảnh báo"): add to the watchlist, open the
// alerts view, start a horizontal line. None of them trades. The action words are taken out of
// the query before the symbols are matched, so "eth alert" still finds ETH.
import { normalize } from "./symbol-list";

export type SymbolActionId = "watch" | "alert" | "hline";

/** Order of the Actions section. */
export const SYMBOL_ACTIONS: readonly SymbolActionId[] = ["watch", "alert", "hline"];

/** Words (normalized: lower case, no accents) that call each action, English and Vietnamese. */
const WORDS: Record<SymbolActionId, readonly string[]> = {
  watch: ["add", "watch", "watchlist", "follow", "them", "theo", "doi", "theodoi"],
  alert: ["alert", "alarm", "notify", "price", "canh", "bao", "canhbao", "gia"],
  hline: ["draw", "line", "hline", "horizontal", "level", "ve", "ke", "duong", "ngang"],
};

/** A query word calls an action when it equals one of its words, or starts one with 3+ letters
 * ("wat", "hor"), so a trader typing "watch" sees the action before finishing the word. */
function actionsOf(word: string): SymbolActionId[] {
  return SYMBOL_ACTIONS.filter((id) =>
    WORDS[id].some((w) => w === word || (word.length >= 3 && w.startsWith(word))),
  );
}

export interface ActionQuery {
  /** The query without its action words: what the symbols are matched against. */
  symbolQuery: string;
  /** Actions the query asks for, in `SYMBOL_ACTIONS` order; empty when none. */
  actions: SymbolActionId[];
}

export function parseActionQuery(query: string): ActionQuery {
  const kept: string[] = [];
  const found = new Set<SymbolActionId>();
  for (const raw of query.split(/\s+/).filter(Boolean)) {
    const hits = actionsOf(normalize(raw));
    if (hits.length) hits.forEach((a) => found.add(a));
    else kept.push(raw);
  }
  return {
    symbolQuery: kept.join(" "),
    actions: SYMBOL_ACTIONS.filter((a) => found.has(a)),
  };
}
