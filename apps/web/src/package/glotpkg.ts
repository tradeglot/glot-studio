// `.glotpkg` v1 files in the Studio: the
// engine's `package/pack` gives the manifest and entries; this writes the ZIP with the developer
// signature, and reads a package back with every hash and the signature checked.
import { canonical, type GlotpkgManifest, type PackResult } from "@glot-studio/engine-client";
import { signHash, verifySig, type DeveloperSig } from "./signing";
import { readZip, writeZip } from "./zip";

const enc = new TextEncoder();

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function packageHash(manifest: unknown): Promise<string> {
  return `sha256:${hex(await sha256(enc.encode(canonical(manifest))))}`;
}

export interface BuiltPackage {
  bytes: Uint8Array;
  packageHash: string;
  signed: boolean;
}

/** Writes the ZIP; refuses when the engine's hash and this one differ. */
export async function buildPackage(r: PackResult): Promise<BuiltPackage> {
  const hash = await packageHash(r.manifest);
  if (hash !== r.packageHash) throw new Error(`package hash differs: ${hash} vs ${r.packageHash}`);
  const files = r.entries.map((e) => ({ path: e.path, data: enc.encode(e.content) }));
  files.push({ path: "manifest.json", data: enc.encode(JSON.stringify(r.manifest, null, 2)) });
  const sig = await signHash(unhex(hash.slice(7)));
  if (sig) files.push({ path: "signatures/developer.sig", data: enc.encode(JSON.stringify(sig)) });
  return { bytes: writeZip(files), packageHash: hash, signed: sig !== null };
}

export interface OpenedPackage {
  manifest: GlotpkgManifest;
  packageHash: string;
  /** Files under `source/`, by their project path. */
  sources: Record<string, string>;
  signature: "valid" | "invalid" | "unsigned";
  keyId: string | null;
  tests: { count: number; passed?: number; failed?: number } | null;
}

/** Reads a package; throws with the reason when the format or a hash is wrong (§6). */
export async function openPackage(bytes: Uint8Array): Promise<OpenedPackage> {
  const zip = await readZip(bytes);
  const raw = zip.get("manifest.json");
  if (!raw) throw new Error("manifest.json is missing");
  const dec = new TextDecoder();
  const manifest = JSON.parse(dec.decode(raw)) as GlotpkgManifest;
  if (manifest.format !== "glotpkg/1") throw new Error(`unknown format ${String(manifest.format)}`);
  if (manifest.encryption !== "none") throw new Error("encrypted packages are not supported");
  for (const e of manifest.entries ?? []) {
    const data = zip.get(e.path);
    if (!data) throw new Error(`${e.path} is missing`);
    if (data.length !== e.size || `sha256:${hex(await sha256(data))}` !== e.sha256) {
      throw new Error(`${e.path} does not match its hash`);
    }
  }
  const hash = await packageHash(manifest);
  const sources: Record<string, string> = {};
  for (const e of manifest.entries) {
    const path = e.path.startsWith("source/") ? e.path.slice(7) : null;
    if (path && path.endsWith(".glot") && !path.split("/").includes("..")) {
      sources[path] = dec.decode(zip.get(e.path)!);
    }
  }
  const sigRaw = zip.get("signatures/developer.sig");
  let signature: OpenedPackage["signature"] = "unsigned";
  let keyId: string | null = null;
  if (sigRaw) {
    const sig = JSON.parse(dec.decode(sigRaw)) as DeveloperSig;
    keyId = sig.keyId ?? null;
    signature = (await verifySig(sig, unhex(hash.slice(7)))) ? "valid" : "invalid";
  }
  const listed = manifest.entries.some((e) => e.path === "tests/results.json");
  const results = listed ? JSON.parse(dec.decode(zip.get("tests/results.json")!)) : null;
  return { manifest, packageHash: hash, sources, signature, keyId, tests: results };
}

function unhex(s: string): Uint8Array {
  return Uint8Array.from(s.match(/../g)!, (b) => parseInt(b, 16));
}
