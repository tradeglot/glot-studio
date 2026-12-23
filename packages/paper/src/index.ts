// Public API of @glot-studio/paper: one paper account, one risk gate, an append-only journal.
export * from "./types";
export { unitsPerLot } from "./contracts";
export {
  GATE_KEYS,
  checkDraft,
  checkProtect,
  describeLine,
  marketEntry,
  onLossSide,
  referencePrice,
  targetLine,
  type GateContext,
  type GateKey,
  type GateLine,
  type GateReason,
  type GateResult,
} from "./gate";
export {
  MAX_EQUITY_DAYS,
  PaperAccount,
  exitPrice,
  pnlAt,
  type AccountOptions,
  type CloseError,
  type CloseResult,
  type ModifyResult,
  type PlaceResult,
} from "./account";
export { mergeAccounts, uncountedCloses } from "./merge";
export { Journal, mergeJournals, type NewEntry } from "./journal";
export {
  OLD_KEY,
  STATE_VERSION,
  STORE_KEY,
  freshState,
  loadAccount,
  saveAccount,
  type DayMark,
  type PaperState,
  type StorageLike,
} from "./store";
