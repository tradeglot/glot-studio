// Automation wiring: reads TradeGlot ID when the section opens, after each action, on
// focus and every minute while it is shown: the stop-all switch (`/api/account/automation`), the
// sessions and the journals of the newest ones, active mandates and connected venues. A2
// proposals come from the shared `ProposalFeed` (also shown in the Inbox); A3 limits are signed
// in the mandate dialog (C17) with the person's passkey and revoked here. Partner strategies for
// the new session form come from the hub bridge (`<partner>_list_strategies`) and the money rules
// sharing switch, read when the person picks that kind. Signed out or with accounts off nothing is asked beyond `/api/me`.
// Paper only: sessions trade the paper account on the server and never reach a venue or broker.
import { loadAccount } from "../account/account";
import { AccountError, accountApi } from "../account/api";
import { t } from "../i18n";
import { referenceMarkets } from "../run/live";
import { openMandateDialog } from "../ui/auto/mandate-dialog";
import { ProposalCards } from "../ui/auto/proposal-cards";
import { AutoSection, type AutoData } from "../ui/auto/section";
import type { SessionAction } from "../ui/auto/sessions-table";
import { toast } from "../ui/toast";
import { provideSection } from "../ui/trader-sections";
import type { TraderRail } from "../ui/trader-rail";
import {
  parseAutomation,
  parseJournal,
  parseMandates,
  parseSessions,
  refusal,
  type JournalRow,
  type Mandate,
} from "./auto-sessions";
import { loadSignContext, revokeMandate } from "./mandate-sign";
import { signRefusal, termsFromMandate, termsFromSession, type SessionSeed } from "./mandates";
import type { ProposalFeed } from "./proposal-feed";
import { paperSymbolOf } from "./paper-math";
import { parseStrategies } from "./partner-strategies";
import { reasonOfError, reasonOfStatus, type ToolResult } from "./scores";
import { parseShares } from "./venues";
import type { PartnerList } from "../ui/auto/partner-picker";
import { partnerId, partnerTool } from "../partner";

const POLL_MS = 60_000;
/** Journals read per refresh (newest sessions that are not stopped first). */
const DETAIL_MAX = 8;

const quiet = async <T>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch {
    return null;
  }
};

async function journals(ids: string[]): Promise<Map<string, JournalRow[]>> {
  const out = new Map<string, JournalRow[]>();
  const got = await Promise.all(
    ids.map((id) => quiet(accountApi(`account/paper/sessions/${encodeURIComponent(id)}`))),
  );
  ids.forEach((id, i) => got[i] && out.set(id, parseJournal(got[i])));
  return out;
}

async function venuesOf(): Promise<string[]> {
  const r = await quiet(
    accountApi<{ venues?: { name?: unknown; connected?: unknown }[] }>("account/connections"),
  );
  return (r?.venues ?? [])
    .filter((v) => v.connected === true && typeof v.name === "string")
    .map((v) => v.name as string);
}

export async function loadAutoData(): Promise<AutoData> {
  const me = await loadAccount().catch(() => null);
  const empty: AutoData = {
    signedIn: me?.user ? true : me && me.providers.length ? false : "off",
    automation: { stopped: false, since: null, reason: null },
    sessions: [],
    maxRunning: 5,
    journals: new Map(),
    mandates: [],
    venues: [],
    failed: false,
  };
  if (empty.signedIn !== true) return empty;
  const [auto, list, mandates, venues] = await Promise.all([
    quiet(accountApi("account/automation")),
    quiet(accountApi("account/paper/sessions")),
    quiet(accountApi("account/mandates")),
    venuesOf(),
  ]);
  const { sessions, maxRunning } = parseSessions(list);
  const ids = sessions
    .filter((s) => s.state !== "stopped")
    .slice(0, DETAIL_MAX)
    .map((s) => s.id);
  return {
    ...empty,
    automation: parseAutomation(auto),
    sessions,
    maxRunning,
    journals: await journals(ids),
    mandates: parseMandates(mandates),
    venues,
    failed: list === null,
  };
}

/**
 * Partner strategies for the form: signed out or accounts off ask nothing; the hub's answer
 * (not linked, sharing off) comes first, then the money rules switch a partner session needs.
 */
export async function loadPartners(): Promise<PartnerList> {
  const me = await loadAccount().catch(() => null);
  if (!me) return { reason: "error" };
  if (!me.user) return { reason: me.providers.length ? "signedOut" : "accountsOff" };
  try {
    const out = await accountApi<ToolResult>(`account/hub/${partnerTool("list_strategies")}`, {
      method: "POST",
      body: { arguments: {} },
    });
    if (out?.isError) return { reason: reasonOfError(out) };
    const shares = await quiet(accountApi(`account/partners/${partnerId()}/shares`));
    if (shares && !parseShares(shares).rules) return { reason: "rulesOff" };
    return { strategies: parseStrategies(out) };
  } catch (e) {
    return { reason: e instanceof AccountError ? reasonOfStatus(e.status) : "error" };
  }
}

/** Opens the mandate dialog with terms from the session form or an earlier mandate. */
async function openSign(from: { seed: SessionSeed } | { mandate: Mandate }, done: () => void) {
  const ctx = await loadSignContext();
  const now = Date.now();
  const terms =
    "seed" in from
      ? termsFromSession(from.seed, ctx.caps, now)
      : termsFromMandate(from.mandate, ctx.caps, now);
  openMandateDialog({ terms, ctx, onSigned: done });
}

export function wireAutomation(deps: { rail: TraderRail; proposals: ProposalFeed }): void {
  let section: AutoSection | null = null;
  let loading = false;
  const reload = () => {
    if (!section || loading) return;
    loading = true;
    void loadAutoData()
      .then((d) => section?.setData(d))
      .finally(() => (loading = false));
  };
  const act = async (id: string, action: SessionAction) => {
    try {
      await accountApi(`account/paper/sessions/${encodeURIComponent(id)}/${action}`, {
        method: "POST",
      });
      toast(t(`auto.done.${action}`));
    } catch (e) {
      const r = refusal(e);
      toast(r.detail ? `${t(r.key, r.vars)} ${r.detail}` : t(r.key, r.vars));
    }
    reload();
  };
  const feed = deps.proposals;
  const count = () => section?.setProposals(feed.available ? feed.pending.length : null);
  feed.subscribe(count);
  provideSection("auto", (host) => {
    section = new AutoSection(host, {
      proposalCards: new ProposalCards(feed, "auto-proposals").el,
      signLimits: (from) => void openSign(from, reload),
      revoke: (m) => {
        void revokeMandate(m.id)
          .then(() => toast(t("auto.done.revoke")))
          .catch((e) => toast(t(signRefusal(e).key)))
          .finally(reload);
      },
      symbols: () => [...new Set(referenceMarkets.map((m) => paperSymbolOf(m.query)))],
      act: (id, action) => void act(id, action),
      partners: loadPartners,
      pauseAll: () => {
        const ids = section?.runningIds() ?? [];
        void Promise.all(
          ids.map((id) =>
            accountApi(`account/paper/sessions/${encodeURIComponent(id)}/pause`, {
              method: "POST",
            }).catch(() => null),
          ),
        ).then(() => {
          toast(t("auto.done.pauseAll", { n: ids.length }));
          reload();
        });
      },
      start: async (body) => {
        try {
          await accountApi("account/paper/sessions", { method: "POST", body });
          toast(t("auto.done.start"));
          section?.openForm(false);
          reload();
          return null;
        } catch (e) {
          const r = refusal(e);
          if (e instanceof AccountError && e.code === "automation_stopped") reload();
          return { message: t(r.key, r.vars), detail: r.detail, sharing: r.sharing };
        }
      },
    });
    count();
    reload();
  });
  deps.rail.onShow((id) => {
    if (id !== "auto") return;
    reload();
    void feed.refresh();
  });
  window.addEventListener("focus", () => deps.rail.current === "auto" && reload());
  setInterval(() => deps.rail.current === "auto" && !document.hidden && reload(), POLL_MS);
}
