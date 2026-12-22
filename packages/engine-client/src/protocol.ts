// Engine Protocol 1.0 message shapes used by the Studio.
// Contract: Glot Engine Protocol 1.0 (tradeglot/glot-engine-protocol) (§1 message layer,
// §2 postMessage binding, §7 errors). Shapes marked "G1" follow the engine's current engine
// (crates/glot-engine/CLAUDE.md) where the contract schema is not final yet.

export const PROTOCOL_VERSIONS = ["1.0"] as const;

export interface RpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: unknown;
}
export interface RpcNotification {
  jsonrpc: "2.0";
  method: string;
  params?: unknown;
}
export interface RpcErrorBody {
  code: number;
  message: string;
  data?: { glt?: string; [k: string]: unknown };
}
export interface RpcResponse {
  jsonrpc: "2.0";
  id: number | null;
  result?: unknown;
  error?: RpcErrorBody;
}
export type RpcMessage = RpcRequest | RpcNotification | RpcResponse;

/** One message of the postMessage binding (contract §2). Frames are unused in G1. */
export interface Envelope {
  msg: RpcMessage;
  frames: Record<string, ArrayBuffer>;
}

/** Engine error codes (contract §7). */
export const ErrorCode = {
  MethodNotFound: -32601,
  InvalidParams: -32602,
  ServerNotInitialized: -32002,
  RequestCancelled: -32800,
  NotSupportedHere: -33001,
  SignInRequired: -33002,
  QuotaExceeded: -33003,
  ForbiddenCaller: -33004,
  WorkspaceNotOpen: -33005,
  CompileFailed: -33006,
  LimitExceeded: -33007,
  DataUnavailable: -33008,
} as const;

export interface InitializeResult {
  protocolVersion: string;
  engineVersion: string;
  capabilities: { methods?: string[]; threads?: boolean; simd?: boolean };
}

/** `compile/check` diagnostic (G1 shape; lines and columns start at 1). */
export interface CheckDiagnostic {
  file: string;
  range: { startLine: number; startColumn: number; endLine: number; endColumn: number };
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
}

/** `workspace/files.changed` entry (G1 shape). */
export type FileChange = { path: string; content: string } | { path: string; deleted: true };

/** Who is calling (contract §6). The Studio core sets it; never an extension or AI tool. */
export type Caller = "user" | "cli" | `extension:${string}` | `ai:${string}`;

/** Symbol profile, account and costs for a CSV dataset (G1 shape). Costs must be stated or
 * turned off with `costs: "none"` (GLT-E1201). */
export interface DataProfile {
  costs?: "none";
  capital?: number;
  currency?: string;
  spread?: number;
  slippage?: number;
  commissionPct?: number;
  point?: number;
  qtyStep?: number;
  minQty?: number;
  license?: string;
}

export interface ImportDataParams {
  file: string;
  dataset: string;
  symbol: string;
  timeframe?: string;
  profile?: DataProfile;
}

export interface ImportDataResult {
  dataset: string;
  bars: number;
  from: number;
  to: number;
  timeframe: string;
}

export interface BacktestParams {
  entry: string;
  data: { dataset: string; symbol: string; timeframe: string; from: number; to: number };
  split?: { inSamplePct?: number; gapBars?: number; mode?: "tail" };
  inputs?: Record<string, unknown>;
  seed?: number;
}

export interface BacktestResult {
  runId: string;
  /** A glot-report 1.0 document. */
  report: unknown;
}

/** `convert/<language>` params (methods.schema.json `ConvertParams`). */
export interface ConvertParams {
  source: string;
  languageVersion?: string;
  sizeMode?: "close_to_original" | "portable";
  allowAiRepair?: boolean;
}

/** One conversion report line (the converter adds `items` to `ConvertResult`). */
export interface ConvertItem {
  line: number;
  code: string | null;
  severity: "info" | "warning" | "error" | string;
  message: string;
}

/** `convert/<language>` result (methods.schema.json `ConvertResult`, plus `items`). */
export interface ConvertResult {
  glot: string;
  reportId: string;
  summary: {
    converted: number;
    warnings: number;
    notConverted: number;
    compatUsed: string[];
    aiAssistedLines: number;
  };
  lineMap?: [number, number][];
  items?: ConvertItem[];
}

export type ConvertLanguage = "pine" | "mql5" | "mql4";
