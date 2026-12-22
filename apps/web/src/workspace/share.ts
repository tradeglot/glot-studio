// Read-only share links: the project's Glot files travel inside the URL fragment
// (`#share=<gzip, base64url JSON>`). The fragment never reaches a server, so nothing is uploaded;
// whoever has the link can read the code.

export interface SharedProject {
  /** Format version, so later links can change shape. */
  v: 1;
  files: Record<string, string>;
  active: string | null;
}

export const SHARE_PREFIX = "#share=";
/** Links longer than this may be cut by chat apps; the dialog warns. */
export const SHARE_WARN_LENGTH = 8000;

/** Only `.glot` files are shared: price data stays out, the viewer gets sample bars. */
export function shareable(files: Map<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [p, c] of files) if (p.endsWith(".glot")) out[p] = c;
  return out;
}

export async function encodeShare(project: SharedProject): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(project));
  const gz = await pipe(bytes, new CompressionStream("gzip"));
  return SHARE_PREFIX + toBase64Url(gz);
}

/** Reads a `#share=` fragment; null when absent or broken. */
export async function decodeShare(hash: string): Promise<SharedProject | null> {
  if (!hash.startsWith(SHARE_PREFIX)) return null;
  try {
    const gz = fromBase64Url(hash.slice(SHARE_PREFIX.length));
    const json = new TextDecoder().decode(await pipe(gz, new DecompressionStream("gzip")));
    const p = JSON.parse(json) as SharedProject;
    if (p.v !== 1 || typeof p.files !== "object" || p.files === null) return null;
    const files: Record<string, string> = {};
    for (const [k, v] of Object.entries(p.files)) {
      if (typeof v === "string" && k.endsWith(".glot") && !k.split("/").includes("..")) {
        files[k] = v;
      }
    }
    const active = typeof p.active === "string" && p.active in files ? p.active : null;
    return { v: 1, files, active };
  } catch {
    return null;
  }
}

/** Where a shared file lands when copied into a project that already has that path. */
export function copyPath(path: string, existing: Set<string>): string {
  if (!existing.has(path)) return path;
  const dot = path.lastIndexOf(".");
  for (let i = 2; ; i++) {
    const next = `${path.slice(0, dot)}-${i}${path.slice(dot)}`;
    if (!existing.has(next)) return next;
  }
}

async function pipe(data: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
