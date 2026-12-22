// The A2 proposal queue in the browser (K5): reads `GET /api/account/proposals?state=pending` every
// 30 s while signed in and the page is shown, on focus (a push notification's click focuses the
// tab) and after each decision; approves or rejects one with `POST .../:id/approve|reject`. New
// pending ones become "needs you" items in the inbox; decided or expired ones are marked read.
// Approving fills on the paper account on TradeGlot's servers; nothing reaches a venue or broker.
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import type { Inbox } from "./inbox";
import {
  decideRefusal,
  filledPrice,
  parseProposals,
  pendingOf,
  proposalDedupe,
  proposalItem,
  type Outcome,
  type Proposal,
} from "./proposals";

export const POLL_MS = 30_000;

export type Decision = "approve" | "reject";

export class ProposalFeed {
  /** Pending proposals, soonest to expire first. */
  pending: Proposal[] = [];
  /** null until read; false when TradeGlot ID has no proposal queue (or it failed). */
  available: boolean | null = null;
  private signedIn = false;
  private loading = false;
  /** What subscribers last saw, so an unchanged read does not repaint (and cancel a hold). */
  private shown = "";
  private readonly subs = new Set<() => void>();

  constructor(private readonly inbox: Inbox | null) {}

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** Starts polling once `/api/me` says the person is signed in. */
  start(): void {
    void loadAccount()
      .then((me) => {
        if (!me.user) return;
        this.signedIn = true;
        void this.refresh();
        setInterval(() => !document.hidden && void this.refresh(), POLL_MS);
        window.addEventListener("focus", () => void this.refresh());
        document.addEventListener("visibilitychange", () => {
          if (!document.hidden) void this.refresh();
        });
      })
      .catch(() => undefined);
  }

  async refresh(): Promise<void> {
    if (!this.signedIn || this.loading) return;
    this.loading = true;
    try {
      const list = parseProposals(await accountApi("account/proposals?state=pending"));
      this.available = list !== null;
      this.set(list ?? []);
    } catch {
      if (this.available !== false) {
        this.available = false;
        this.shown = "";
        this.emit();
      }
    } finally {
      this.loading = false;
    }
  }

  /** Approves or rejects one; resolves to null when done, else the refusal in words. */
  async decide(id: string, what: Decision): Promise<{ ok: true; price: string | null } | Outcome> {
    try {
      const body = await accountApi(`account/proposals/${encodeURIComponent(id)}/${what}`, {
        method: "POST",
      });
      this.drop(id);
      return { ok: true, price: filledPrice(body) };
    } catch (e) {
      const r = decideRefusal(e);
      if (r.gone) this.drop(id);
      return r;
    } finally {
      void this.refresh();
    }
  }

  private drop(id: string): void {
    this.set(this.pending.filter((p) => p.id !== id));
  }

  private set(list: Proposal[]): void {
    const next = pendingOf(list, Date.now());
    const sig = JSON.stringify([this.available, next.map((p) => [p.id, p.expiresAt])]);
    const same = sig === this.shown;
    this.shown = sig;
    this.pending = next;
    const keep = new Set(this.pending.map((p) => proposalDedupe(p.id)));
    for (const p of this.pending) this.inbox?.add(proposalItem(p));
    for (const i of this.inbox?.list() ?? [])
      if (i.dedupe?.startsWith(proposalDedupe("")) && !keep.has(i.dedupe) && !i.read)
        this.inbox?.resolve(i.dedupe);
    if (!same) this.emit();
  }

  private emit(): void {
    for (const fn of this.subs) fn();
  }
}
