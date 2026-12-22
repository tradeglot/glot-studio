// The chat's live progress through the Studio's account bridge: POST
// /api/account/hub/assistant_chat?stream=1 answers NDJSON lines from the hub, `{ "event": {...} }`
// while the answer forms (reading data, thinking, the text so far) and `{ "done": {...} }` last,
// which carries what the plain call returns (`{ ok, result }` or `{ ok: false, status, error }`).
// An older TradeGlot ID answers plain JSON; that is read as the plain call.
import { AccountError } from "../account/api";
import type { TalkProgress } from "./talk";

const STAGES = new Set(["reading", "thinking", "writing"]);

/** One event line's progress, or null when the line is not one. */
export function progressOf(v: unknown): TalkProgress | null {
  const e = (v as { event?: Record<string, unknown> } | null)?.event;
  if (!e || typeof e.stage !== "string" || !STAGES.has(e.stage)) return null;
  return {
    stage: e.stage as TalkProgress["stage"],
    ...(typeof e.text === "string" ? { text: e.text } : {}),
    ...(Array.isArray(e.tools)
      ? { tools: e.tools.filter((x): x is string => typeof x === "string") }
      : {}),
  };
}

/** The `done` line's answer: the tool result, or an AccountError with the hub's status. */
function finish(done: Record<string, unknown>): unknown {
  if (done.ok) return done.result;
  const status = typeof done.status === "number" ? done.status : 502;
  throw new AccountError(String(done.error ?? "hub_failed"), status, done);
}

export async function hubStream(
  tool: string,
  args: Record<string, unknown>,
  onEvent: (e: TalkProgress) => void,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  const r = await fetcher(`/api/account/hub/${tool}?stream=1`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ arguments: args }),
  });
  const type = r.headers.get("content-type") ?? "";
  if (!r.ok || !type.includes("ndjson") || !r.body) {
    const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw new AccountError(String(body.error ?? `http_${r.status}`), r.status, body);
    return body;
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let done: Record<string, unknown> | null = null;
  const take = (line: string): void => {
    if (!line.trim()) return;
    let v: unknown;
    try {
      v = JSON.parse(line);
    } catch {
      return;
    }
    const p = progressOf(v);
    if (p) onEvent(p);
    const d = (v as { done?: unknown }).done;
    if (d && typeof d === "object") done = d as Record<string, unknown>;
  };
  for (;;) {
    const { value, done: end } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      take(buf.slice(0, i));
      buf = buf.slice(i + 1);
    }
    if (end) break;
  }
  take(buf);
  if (!done) throw new AccountError("hub_failed", 502, {});
  return finish(done);
}
