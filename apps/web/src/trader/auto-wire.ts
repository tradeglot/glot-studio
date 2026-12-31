// "Your AI" wiring: reads TradeGlot ID when the section opens, after each action, on focus and every
// minute while it is shown: the stop-all switch (`/api/account/automation`), the bots (paper
// sessions) and the journals of the newest ones, the limits self-running ones have, the money rules
// and the outside apps the person connected. A2 proposals come from the shared `ProposalFeed` (also
// shown in the Inbox). Starting, renewing for 7 days, turning off and disconnecting go back the same
// way. Partner strategies for the session form come from the hub bridge
// (`<partner>_list_strategies`) and the money rules sharing switch, read when the person picks that
// kind. Signed out or with accounts off nothing is asked beyond `/api/me`. Paper only: bots trade the
// paper account on the server and never reach a venue or broker.
import { loadAccount } from "../account/account";
import { AccountError, accountApi } from "../account/api";
import { t, type MessageKey } from "../i18n";
import { referenceMarkets } from "../run/live";
import { ProposalCards } from "../ui/auto/proposal-cards";
import type { SessionAction } from "../ui/auto/ai-list";
import { AutoSection, type AutoData } from "../ui/auto/section";
import { editSession } from "../ui/auto/session-edit";
import { toast } from "../ui/toast";
import { provideSection } from "../ui/trader-sections";
import type { TraderRail } from "../ui/trader-rail";
import {
  parseAutomation,
  parseJournal,
  parseMandates,
  parseSessions,
  refusal,
  sessionBody,
  type JournalRow,
} from "./auto-sessions";
import { parseApps } from "./connected-apps";
import { capsOf, DEFAULT_CAPS, RENEW_DAYS } from "./mandates";
import type { OwnWiring } from "./own-wire";
import { titleOf } from "./own-accounts";
import type { PaperSession } from "./paper-session";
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

export async function loadAutoData(): Promise<AutoData> {
  const me = await loadAccount().catch(() => null);
  const empty: AutoData = {
    signedIn: me?.user ? true : me && me.providers.length ? false : "off",
    automation: { stopped: false, since: null, reason: null },
    sessions: [],
    maxRunning: 5,
    journals: new Map(),
    mandates: [],
    apps: [],
    caps: DEFAULT_CAPS,
    failed: false,
  };
  if (empty.signedIn !== true) return empty;
  const [auto, list, mandates, rules, apps] = await Promise.all([
    quiet(accountApi("account/automation")),
    quiet(accountApi("account/paper/sessions")),
    quiet(accountApi("account/mandates")),
    quiet(accountApi("account/money-rules")),
    quiet(accountApi("account/apps")),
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
    apps: parseApps(apps),
    caps: capsOf(rules),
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

/** The paper account's equity and highest equity, for the start card's amounts. */
const fundsOf = (s: PaperSession) => ({
  equity: s.account.equity(),
  peak: s.account.peakEquity(),
});

export function wireAutomation(deps: {
  rail: TraderRail;
  proposals: ProposalFeed;
  session: PaperSession;
  own: OwnWiring;
}): void {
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
        ...(action === "renew" ? { body: { days: RENEW_DAYS } } : {}),
      });
      toast(t(`auto.done.${action}`, { n: RENEW_DAYS }));
    } catch (e) {
      const r = refusal(e);
      toast(r.detail ? `${t(r.key, r.vars)} ${r.detail}` : t(r.key, r.vars));
    }
    reload();
  };
  const feed = deps.proposals;
  const takeBack = (path: string, done: MessageKey) => {
    void accountApi(path, { method: "DELETE" })
      .then(() => toast(t(done)))
      .catch((e) => {
        const r = refusal(e);
        toast(t(r.key, r.vars));
      })
      .finally(reload);
  };
  /** Starts a bot; the refusal in words, or null once it runs. */
  const start = async (body: Record<string, unknown>) => {
    try {
      await accountApi("account/paper/sessions", { method: "POST", body });
    } catch (e) {
      const r = refusal(e);
      if (e instanceof AccountError && e.code === "automation_stopped") reload();
      return { message: t(r.key, r.vars), detail: r.detail, sharing: r.sharing };
    }
    toast(t("auto.done.start"));
    section?.add(null);
    reload();
    return null;
  };
  /** Saves a change of a bot; the refusal in words, or null. */
  const change = async (id: string, body: Record<string, unknown>) => {
    try {
      await accountApi(`account/paper/sessions/${encodeURIComponent(id)}`, { method: "PUT", body });
    } catch (e) {
      const r = refusal(e);
      return [t(r.key, r.vars), r.detail].filter(Boolean).join(" ");
    }
    toast(t("auto.done.edit"));
    reload();
    return null;
  };
  provideSection("auto", (host) => {
    section = new AutoSection(host, {
      proposalCards: new ProposalCards(feed, "auto-proposals").el,
      revoke: (m) => takeBack(`account/mandates/${encodeURIComponent(m.id)}`, "auto.done.revoke"),
      disconnect: (a) => takeBack(`account/apps/${encodeURIComponent(a.id)}`, "auto.done.apps"),
      funds: () => fundsOf(deps.session),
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
      edit: (s) => editSession(s, (body) => change(s.id, body)),
      remove: (s) => {
        section?.open(null);
        takeBack(`account/paper/sessions/${encodeURIComponent(s.id)}`, "auto.done.delete");
      },
      demoAccounts: () =>
        deps.own.store.accounts
          .filter((a) => a.venue === "mt5" && a.money === "demo" && a.trades)
          .map((a) => ({ id: a.id, label: titleOf(a) })),
      start,
      startSimple: async (values) => {
        const r = sessionBody(values);
        if ("problem" in r) return t(`auto.problem.${r.problem}` as MessageKey);
        const err = await start(r.body);
        return err ? [err.message, err.detail].filter(Boolean).join(" ") : null;
      },
    });
    reload();
  });
  deps.session.subscribe(() => {
    if (deps.rail.current === "auto") section?.fundsChanged();
  });
  deps.rail.onShow((id) => {
    if (id !== "auto") return;
    reload();
    void feed.refresh();
  });
  window.addEventListener("focus", () => deps.rail.current === "auto" && reload());
  setInterval(() => deps.rail.current === "auto" && !document.hidden && reload(), POLL_MS);
}
