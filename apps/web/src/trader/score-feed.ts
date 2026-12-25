// Partner scores through the K1 bridge (POST /api/account/hub/:tool, which the Studio Worker
// passes to TradeGlot ID; ID allowlists the read-only tools and runs them on the MCP hub). Signed
// out, accounts off, partner not linked, sharing off or any failure: no scores and a reason, so
// the table and the watchlist keep working with prices only. Refreshed once a minute while the
// Trader role is shown. Read-only: no tool here can place an order.
import { loadAccount, type AccountState } from "../account/account";
import { AccountError, accountApi } from "../account/api";
import {
  latestSignal,
  parseSymbols,
  reasonOfError,
  reasonOfStatus,
  partnerSymbolFor,
  type HiddenReason,
  type Signal,
  type ToolResult,
} from "./scores";
import { getPartner, partnerTool } from "../partner";
import { canConnect, directCall, directState, isDirect } from "../hub/direct";

export const SCORE_REFRESH_MS = 60_000;
/** Most symbols asked per refresh (the hub keeps a per-person limit). */
export const SCORE_MAX_SYMBOLS = 8;
const TF = "M15";

/** `connect`: a self-hosted Studio not connected to TradeGlot; `hubNoPartner`: connected, partner not linked. */
export type ScoreStatus = "loading" | "ok" | HiddenReason | "connect" | "hubNoPartner";

type Hub = (tool: string, args: Record<string, unknown>) => Promise<ToolResult>;

const bridge: Hub = (tool, args) =>
  isDirect()
    ? directCall(tool, args)
    : accountApi<ToolResult>(`account/hub/${tool}`, { method: "POST", body: { arguments: args } });

/** Why a self-hosted Studio shows no scores; null when the hub connection is up (or not offered). */
function directReason(): ScoreStatus | null {
  if (isDirect() || !canConnect()) return null;
  return directState() === "noPartner"
    ? "hubNoPartner"
    : directState() === "error"
      ? "error"
      : "connect";
}

class Hidden extends Error {
  constructor(readonly reason: ScoreStatus) {
    super(reason);
  }
}

export class ScoreFeed {
  status: ScoreStatus = "loading";
  /** Signal by paper symbol (`BTCUSDT`, `XAUUSD`). */
  readonly signals = new Map<string, Signal>();
  private listed: string[] | null = null;
  private readonly subs = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly symbols: () => string[],
    private readonly hub: Hub = bridge,
    private readonly account: () => Promise<AccountState> = loadAccount,
  ) {}

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  get shown(): boolean {
    return this.status === "ok";
  }

  /** Starts the minute refresh; `active` says whether anyone looks now. */
  start(active: () => boolean): void {
    if (this.timer) return;
    if (active()) void this.refresh();
    this.timer = setInterval(() => {
      if (active() && !document.hidden) void this.refresh();
    }, SCORE_REFRESH_MS);
  }

  /** Asks the hub again now (the table's open, a symbol list change). */
  async refresh(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.load();
      this.status = "ok";
    } catch (e) {
      this.signals.clear();
      this.status =
        e instanceof Hidden
          ? e.reason
          : e instanceof AccountError
            ? reasonOfStatus(e.status)
            : "error";
    } finally {
      this.running = false;
      for (const fn of this.subs) fn();
    }
  }

  private async call(tool: string, args: Record<string, unknown>): Promise<ToolResult> {
    const out = await this.hub(tool, args);
    if (out?.isError) throw new Hidden(reasonOfError(out));
    return out;
  }

  private async load(): Promise<void> {
    const direct = this.hub === bridge ? directReason() : null;
    if (direct) throw new Hidden(direct);
    if (!(this.hub === bridge && isDirect() && getPartner())) {
      const me = await this.account().catch(() => null);
      if (!me) throw new Hidden("error");
      if (!me.user) throw new Hidden(me.providers.length ? "signedOut" : "accountsOff");
    }
    this.listed ??= parseSymbols(await this.call(partnerTool("list_symbols"), {}));
    const pairs = this.symbols()
      .map((paper) => [paper, partnerSymbolFor(paper, this.listed ?? [])] as const)
      .filter((p): p is readonly [string, string] => p[1] !== null)
      .slice(0, SCORE_MAX_SYMBOLS);
    const next = new Map<string, Signal>();
    for (const [paper, sym] of pairs) {
      const s = latestSignal(
        await this.call(partnerTool("get_signals"), { symbol: sym, tf: TF, limit: 3 }),
      );
      if (s) next.set(paper, s);
    }
    this.signals.clear();
    for (const [k, v] of next) this.signals.set(k, v);
  }
}
