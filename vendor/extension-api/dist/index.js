import {
  LIMITS,
  THEME_TOKENS
} from "./chunk-KSMRSD2X.js";

// src/context.ts
var CONTEXT_MEMBERS = [
  "extension",
  "log",
  "commands",
  "panels",
  "chart",
  "report",
  "data",
  "editor",
  "fetch"
];

// src/index.ts
var API_VERSION = "1.0";
function defineExtension(extension) {
  return extension;
}
export {
  API_VERSION,
  CONTEXT_MEMBERS,
  LIMITS,
  THEME_TOKENS,
  defineExtension
};
