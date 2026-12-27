/** What a line of an explanation is about; readers tolerate new values. */
export type ExplainRole =
  | "entry"
  | "exit"
  | "limit"
  | "state"
  | "value"
  | "draw"
  | "alert"
  | "setting"
  | "other"
  | (string & {});

/** One thing a program does: `text`, when all of `when` hold, with `details`. */
export interface ExplainLine {
  role: ExplainRole;
  /** 1-based source line; 0 when there is none. */
  line: number;
  text: string;
  when: string[];
  details: string[];
}

/** `compile/explain` result (spec §4.7). */
export interface ExplainResult {
  file: string;
  /** Language of the words, which may differ from the one asked for. */
  lang: string;
  kind: string;
  title: string;
  lines: ExplainLine[];
  /** Pieces of code left as code; show them with the explanation. */
  unread: string[];
  text: string;
}
