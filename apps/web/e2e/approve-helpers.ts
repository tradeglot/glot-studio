// Shared steps for the mandate and proposal specs: TradeGlot ID's proposal queue and mandate
// routes mocked with page.route (registered after `mockId`, so they win), made-up proposals, and
// a CDP virtual authenticator holding one passkey for `localhost`. No live host is asked and
// nothing is sent to a venue.
import { createPublicKey, generateKeyPairSync, type KeyObject } from "node:crypto";
import type { Page, Route } from "@playwright/test";

export const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });
const pathOf = (r: Route) => new URL(r.request().url()).pathname.replace("/api/", "");

/** A made-up pending proposal (not market data); `ttl` ms from now until it expires. */
export function proposal(id: string, over: Record<string, unknown> = {}, ttl = 14 * 60_000) {
  return {
    id,
    sessionId: "pss_b",
    source: "bot",
    symbol: "BTCUSDT",
    side: "BUY",
    order: {
      type: "market",
      lots: 0.01,
      riskPct: 0.5,
      entry: "97380",
      stop: "95900",
      target: "99000",
    },
    reason: "ma cross up",
    gate: { ok: true, reasons: [], risk: 14.8, riskPct: 0.15 },
    state: "pending",
    result: null,
    createdAt: Date.now() - 60_000,
    expiresAt: Date.now() + ttl,
    decidedAt: null,
    ...over,
  };
}

export interface ProposalMock {
  list: Record<string, unknown>[];
  decisions: string[];
}

/** Proposals: GET pending, POST approve/reject; `answers[id]` overrides one approve answer. */
export async function mockProposals(
  page: Page,
  list: Record<string, unknown>[],
  answers: Record<string, [number, unknown]> = {},
): Promise<ProposalMock> {
  const m: ProposalMock = { list: [...list], decisions: [] };
  await page.route("**/api/account/proposals**", (r) => {
    const path = pathOf(r);
    if (r.request().method() === "GET") return json(r, { proposals: m.list, maxPending: 20 });
    m.decisions.push(path);
    const [, , id, action] = path.split("/");
    const answer = action === "approve" ? answers[id!] : undefined;
    if (answer && answer[0] !== 200) {
      if (answer[0] !== 503 && answer[0] !== 423) m.list = m.list.filter((p) => p.id !== id);
      if ((answer[1] as { error?: string }).error === "paper_busy") m.list = [...list];
      return json(r, answer[1], answer[0]);
    }
    const p = m.list.find((x) => x.id === id);
    m.list = m.list.filter((x) => x.id !== id);
    const state = action === "approve" ? "filled" : "rejected";
    const result = action === "approve" ? { price: "97400", fill: { price: "97400" } } : null;
    return json(r, { proposal: { ...p, state, result } });
  });
  return m;
}

export interface Passkey {
  credentialId: string;
  publicKey: KeyObject;
}

/** A CDP virtual authenticator with one passkey for rp id `localhost`. */
export async function virtualPasskey(page: Page): Promise<Passkey> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const raw = Buffer.from("tg-passkey-1");
  await cdp.send("WebAuthn.addCredential", {
    authenticatorId,
    credential: {
      credentialId: raw.toString("base64"),
      isResidentCredential: false,
      rpId: "localhost",
      privateKey: privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
      signCount: 0,
    },
  });
  return { credentialId: raw.toString("base64url"), publicKey: createPublicKey(privateKey) };
}

export interface MandateMock {
  mandates: Record<string, unknown>[];
  challenges: unknown[];
  signs: Record<string, unknown>[];
  revokes: string[];
}

export interface MandateOpts {
  passkeys?: number;
  credentialId?: string;
  /** Status and body for the challenge instead of a ticket. */
  challenge?: [number, unknown];
  rules?: Record<string, number>;
}

export const CHALLENGE = Buffer.from("made-up-challenge-0123456789abcdef").toString("base64url");

/** Mandates (list, challenge, sign, revoke), money rules and the passkey count. */
export async function mockMandates(page: Page, o: MandateOpts = {}): Promise<MandateMock> {
  const m: MandateMock = { mandates: [], challenges: [], signs: [], revokes: [] };
  await page.route("**/api/account/money-rules", (r) =>
    json(r, {
      rules: o.rules ?? { maxRiskPct: 1, dailyLossPct: 3, pauseDrawdownPct: 8, maxOpen: 3 },
    }),
  );
  await page.route("**/api/account/identities", (r) =>
    json(r, { identities: [{ provider: "github", createdAt: 1 }], passkeys: o.passkeys ?? 1 }),
  );
  await page.route("**/api/account/mandates**", (r) => {
    const req = r.request();
    const path = pathOf(r);
    if (req.method() === "GET") return json(r, { active: m.mandates, past: [] });
    if (req.method() === "DELETE") {
      m.revokes.push(path.split("/").at(-1)!);
      m.mandates = [];
      return json(r, { mandate: { id: path.split("/").at(-1), revokedAt: Date.now() } });
    }
    const body = req.postDataJSON() as Record<string, unknown>;
    if (path.endsWith("/challenge")) {
      m.challenges.push(body);
      if (o.challenge) return json(r, o.challenge[1], o.challenge[0]);
      return json(r, {
        ticket: "made-up-ticket",
        publicKey: {
          challenge: CHALLENGE,
          rpId: "localhost",
          allowCredentials: [{ type: "public-key", id: o.credentialId ?? "AAAA" }],
          userVerification: "required",
          timeout: 60_000,
        },
        terms: body.terms,
      });
    }
    m.signs.push(body);
    const terms = body.terms as Record<string, unknown>;
    const mandate = {
      id: "mdt_new",
      ...terms,
      termsHash: "h",
      signedAt: Date.now(),
      revokedAt: null,
    };
    m.mandates = [mandate];
    return json(r, { mandate }, 201);
  });
  return m;
}
