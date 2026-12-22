// Glot syntax highlighting for Monaco. Keywords and literals follow
// the glot-spec grammar (tradeglot/glot-spec) (grammar 0.3, "Tokens" and "Keywords (37)").
import type { languages } from "monaco-editor";

export const LANGUAGE_ID = "glot";

export const KEYWORDS = [
  "glot",
  "indicator",
  "strategy",
  "expert",
  "library",
  "input",
  "let",
  "mut",
  "var",
  "varip",
  "const",
  "fn",
  "return",
  "struct",
  "enum",
  "class",
  "interface",
  "impl",
  "if",
  "else",
  "for",
  "in",
  "while",
  "match",
  "break",
  "continue",
  "and",
  "or",
  "not",
  "na",
  "true",
  "false",
  "import",
  "export",
  "use",
  "each",
  "test",
];

export const CONTEXT_WORDS = [
  "version",
  "as",
  "self",
  "where",
  "crosses_over",
  "crosses_under",
  "crosses",
  "is",
  "risk",
  "on_init",
  "on_tick",
  "on_bar",
  "on_timer",
  "on_trade",
  "on_deinit",
];

export const languageConfiguration: languages.LanguageConfiguration = {
  comments: { lineComment: "//", blockComment: ["/*", "*/"] },
  brackets: [
    ["{", "}"],
    ["[", "]"],
    ["(", ")"],
  ],
  autoClosingPairs: [
    { open: "{", close: "}" },
    { open: "[", close: "]" },
    { open: "(", close: ")" },
    { open: '"', close: '"', notIn: ["string"] },
  ],
  surroundingPairs: [
    { open: "{", close: "}" },
    { open: "(", close: ")" },
    { open: '"', close: '"' },
  ],
  indentationRules: { increaseIndentPattern: /\{\s*$/, decreaseIndentPattern: /^\s*\}/ },
};

export const monarch: languages.IMonarchLanguage = {
  defaultToken: "",
  keywords: KEYWORDS,
  contextWords: CONTEXT_WORDS,
  timeframes: /M1|M3|M5|M15|M30|H1|H2|H4|H6|H8|H12|D1|W1|MN1/,
  tokenizer: {
    root: [
      [/\/\/\/.*$/, "comment.doc"],
      [/\/\/.*$/, "comment"],
      [/\/\*/, "comment", "@comment"],
      [/"/, "string", "@string"],
      [/#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?\b/, "number.color"],
      [/\b(M1|M3|M5|M15|M30|H1|H2|H4|H6|H8|H12|D1|W1|MN1)\b/, "number.timeframe"],
      [/\d[\d_]*(\.\d+)?%/, "number.pct"],
      [/\d+(ms|s|m|h|d)\b/, "number.duration"],
      [/\d[\d_]*\.\d[\d_]*([eE][+-]?\d+)?/, "number.float"],
      [/\d[\d_]*/, "number"],
      [
        /[A-Za-z_]\w*/,
        {
          cases: {
            "@keywords": "keyword",
            "@contextWords": "keyword.context",
            "@default": "identifier",
          },
        },
      ],
      [/[{}()[\]]/, "@brackets"],
      [/[=<>!+\-*/%@.:,?]+/, "operator"],
      [/\s+/, "white"],
    ],
    comment: [
      [/[^/*]+/, "comment"],
      [/\*\//, "comment", "@pop"],
      [/[/*]/, "comment"],
    ],
    string: [
      [/[^\\"{]+/, "string"],
      [/\{[^}]*\}/, "string.interpolation"],
      [/\\./, "string.escape"],
      [/"/, "string", "@pop"],
    ],
  },
};
