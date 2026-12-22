// Project-wide text search (activity bar "Search"): every file except price data, by plain
// text or regular expression, at most 500 matches.

export interface SearchOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
}

export interface SearchMatch {
  path: string;
  line: number;
  /** 1-based column of the match start. */
  col: number;
  length: number;
  text: string;
}

export const MAX_MATCHES = 500;

/** The pattern for `query`, or an error message when the regular expression is invalid. */
export function pattern(query: string, o: SearchOptions): RegExp | string {
  let src = o.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (o.wholeWord) src = `\\b(?:${src})\\b`;
  try {
    return new RegExp(src, o.caseSensitive ? "g" : "gi");
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export function searchFiles(
  files: Map<string, string>,
  query: string,
  o: SearchOptions = {},
): SearchMatch[] | string {
  if (!query) return [];
  const re = pattern(query, o);
  if (typeof re === "string") return re;
  const out: SearchMatch[] = [];
  for (const [path, content] of files) {
    if (path.endsWith(".csv")) continue;
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      re.lastIndex = 0;
      for (let m = re.exec(lines[i]!); m; m = re.exec(lines[i]!)) {
        if (m[0].length === 0) {
          re.lastIndex++;
          continue;
        }
        out.push({ path, line: i + 1, col: m.index + 1, length: m[0].length, text: lines[i]! });
        if (out.length >= MAX_MATCHES) return out;
      }
    }
  }
  return out;
}
