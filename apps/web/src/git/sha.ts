// Git object ids for file contents, so the Studio can tell which files changed since the last sync
// without downloading them: the id of a blob is SHA-1 over "blob <byte length>\0<bytes>".
export async function blobSha(content: string): Promise<string> {
  const body = new TextEncoder().encode(content);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  const d = new Uint8Array(await crypto.subtle.digest("SHA-1", all));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
