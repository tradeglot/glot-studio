// Passkeys in the browser (WebAuthn). The server sends options with base64url strings; the
// browser API wants ArrayBuffers, and the answers go back as base64url again.
import { desktop } from "../desktop/bridge";
import { accountApi } from "./api";

const toBytes = (s: string): Uint8Array<ArrayBuffer> => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
};
const toB64 = (buf: ArrayBuffer): string => {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** The desktop app's web view has passkeys on Windows only; elsewhere they stay in the browser. */
export const passkeysSupported = (): boolean =>
  typeof window !== "undefined" &&
  ["windows", undefined].includes(desktop()?.os) &&
  "PublicKeyCredential" in window &&
  Boolean(navigator.credentials);

interface RegOptions {
  ticket: string;
  publicKey: {
    challenge: string;
    rp: { id: string; name: string };
    user: { id: string; name: string; displayName: string };
    pubKeyCredParams: { type: "public-key"; alg: number }[];
    authenticatorSelection: AuthenticatorSelectionCriteria;
    attestation: AttestationConveyancePreference;
    excludeCredentials: { type: "public-key"; id: string }[];
    timeout: number;
  };
}

/** Creates a passkey for the signed-in account. */
export async function addPasskey(name: string): Promise<void> {
  const o = await accountApi<RegOptions>("account/passkeys/options", { method: "POST" });
  const pk = o.publicKey;
  const cred = (await navigator.credentials.create({
    publicKey: {
      ...pk,
      challenge: toBytes(pk.challenge),
      user: { ...pk.user, id: new TextEncoder().encode(pk.user.id) },
      excludeCredentials: pk.excludeCredentials.map((c) => ({ type: c.type, id: toBytes(c.id) })),
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelled");
  const res = cred.response as AuthenticatorAttestationResponse;
  await accountApi("account/passkeys", {
    method: "POST",
    body: {
      ticket: o.ticket,
      name,
      response: {
        clientDataJSON: toB64(res.clientDataJSON),
        attestationObject: toB64(res.attestationObject),
      },
    },
  });
}

/** Signs in with a passkey (the browser offers the person's saved passkeys for tradeglot.com). */
export async function signInWithPasskey(): Promise<void> {
  const o = await accountApi<{
    ticket: string;
    publicKey: { challenge: string; rpId: string; timeout: number };
  }>("auth/passkey/options", { method: "POST" });
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: toBytes(o.publicKey.challenge),
      rpId: o.publicKey.rpId,
      timeout: o.publicKey.timeout,
      userVerification: "preferred",
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelled");
  const r = cred.response as AuthenticatorAssertionResponse;
  await accountApi("auth/passkey/verify", {
    method: "POST",
    body: {
      ticket: o.ticket,
      response: {
        id: cred.id,
        clientDataJSON: toB64(r.clientDataJSON),
        authenticatorData: toB64(r.authenticatorData),
        signature: toB64(r.signature),
      },
    },
  });
}

/** Asks TradeGlot ID to email a sign-in link that returns to this page. */
export const emailSignIn = (email: string, returnTo: string) =>
  accountApi("auth/email/start", { method: "POST", body: { email, return: returnTo } });

/** Options of a challenge bound to something the person signs (a mandate's terms). */
export interface BoundOptions {
  challenge: string;
  rpId: string;
  allowCredentials: { type: "public-key"; id: string }[];
  userVerification: UserVerificationRequirement;
  timeout: number;
}

export interface Assertion {
  id: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}

/**
 * Asks the browser for an assertion over the server's challenge with one of the person's own
 * passkeys (`navigator.credentials.get`); the answer goes back as base64url fields.
 */
export async function passkeyAssertion(pk: BoundOptions): Promise<Assertion> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: toBytes(pk.challenge),
      rpId: pk.rpId,
      timeout: pk.timeout,
      userVerification: pk.userVerification,
      allowCredentials: pk.allowCredentials.map((c) => ({ type: c.type, id: toBytes(c.id) })),
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelled");
  const r = cred.response as AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    clientDataJSON: toB64(r.clientDataJSON),
    authenticatorData: toB64(r.authenticatorData),
    signature: toB64(r.signature),
  };
}
