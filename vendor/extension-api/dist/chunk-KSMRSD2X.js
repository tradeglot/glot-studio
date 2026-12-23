// src/limits.ts
var THEME_TOKENS = [
  "bg",
  "surface",
  "surface2",
  "border",
  "text",
  "muted",
  "accent"
];
var LIMITS = {
  /** Time for `activate`, a report section or an overlay to answer. Commands have no limit. */
  answerMs: 5e3,
  /** Time `deactivate` has before the sandbox is removed. */
  deactivateMs: 1e3,
  /** Canvas operations recorded per overlay and draw; later ones are dropped. */
  overlayOperations: 5e3,
  /** Blocks shown per report section, and rows shown per table block. */
  reportBlocks: 50,
  tableRows: 200,
  /** Characters kept of one log message. */
  logCharacters: 2e3,
  /** Bytes of one package file. */
  fileBytes: 512 * 1024
};

export {
  THEME_TOKENS,
  LIMITS
};
