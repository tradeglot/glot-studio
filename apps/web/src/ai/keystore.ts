// Bring-your-own API key storage (design §4.6.4: "stored encrypted in the browser, sent only
// to the chosen provider"). The key is encrypted with AES-GCM under a non-extractable
// CryptoKey kept in IndexedDB; only the ciphertext is in localStorage.
const DB = "glot-studio-keys";
const STORE = "keys";
const WRAP_ID = "wrap";
const PREFIX = "glot-studio.ai-key.";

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

async function wrappingKey(): Promise<CryptoKey> {
  const db = await openDb();
  const existing = await idb<CryptoKey | undefined>(db, "readonly", (s) => s.get(WRAP_ID));
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  await idb(db, "readwrite", (s) => s.put(key, WRAP_ID));
  return key;
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function saveKey(provider: string, apiKey: string): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(apiKey);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await wrappingKey(), data);
  localStorage.setItem(PREFIX + provider, `${b64(iv)}.${b64(new Uint8Array(ct))}`);
}

export async function loadKey(provider: string): Promise<string | null> {
  try {
    const stored = localStorage.getItem(PREFIX + provider);
    if (!stored) return null;
    const [iv, ct] = stored.split(".");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unb64(iv!) },
      await wrappingKey(),
      unb64(ct!),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

export function forgetKey(provider: string): void {
  try {
    localStorage.removeItem(PREFIX + provider);
  } catch {
    // ignore
  }
}
