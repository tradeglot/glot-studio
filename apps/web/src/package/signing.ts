// Developer signature for `.glotpkg` (glotpkg-v1 §5): an Ed25519 key made in this browser,
// the private half non-extractable in IndexedDB, so it never leaves the device.
const DB = "glot-studio-signing";
const STORE = "keys";
const ID = "developer";

export interface DeveloperSig {
  alg: "ed25519";
  keyId: string;
  publicKey: string;
  signature: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable"));
  });
}

function idb<T>(db: IDBDatabase, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest) {
  return new Promise<T>((resolve, reject) => {
    const req = f(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB error"));
  });
}

async function keyPair(): Promise<CryptoKeyPair> {
  const db = await openDb();
  const found = await idb<CryptoKeyPair | undefined>(db, "readonly", (s) => s.get(ID));
  if (found) return found;
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  await idb(db, "readwrite", (s) => s.put(pair, ID));
  return pair;
}

export const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export const unb64url = (s: string) => {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b + "=".repeat((4 - (b.length % 4)) % 4)), (c) => c.charCodeAt(0));
};

export async function keyIdOf(publicKey: Uint8Array): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", publicKey as BufferSource)));
}

/** Signs the 32-byte package hash; null when this browser has no Ed25519. */
export async function signHash(hash: Uint8Array): Promise<DeveloperSig | null> {
  try {
    const pair = await keyPair();
    const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const sig = await crypto.subtle.sign("Ed25519", pair.privateKey, hash as BufferSource);
    return {
      alg: "ed25519",
      keyId: await keyIdOf(pub),
      publicKey: b64url(pub),
      signature: b64url(new Uint8Array(sig)),
    };
  } catch {
    return null;
  }
}

export async function verifySig(sig: DeveloperSig, hash: Uint8Array): Promise<boolean> {
  try {
    if (sig.alg !== "ed25519") return false;
    const pub = unb64url(sig.publicKey);
    if ((await keyIdOf(pub)) !== sig.keyId) return false;
    const key = await crypto.subtle.importKey("raw", pub as BufferSource, "Ed25519", false, [
      "verify",
    ]);
    return await crypto.subtle.verify(
      "Ed25519",
      key,
      unb64url(sig.signature) as BufferSource,
      hash as BufferSource,
    );
  } catch {
    return false;
  }
}

/** The key id of this browser's signing key, made on first use. */
export async function myKeyId(): Promise<string | null> {
  try {
    const pub = new Uint8Array(await crypto.subtle.exportKey("raw", (await keyPair()).publicKey));
    return keyIdOf(pub);
  } catch {
    return null;
  }
}
