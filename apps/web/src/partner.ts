// The AI analytics partner this Studio is set up with, if any. Its id (hub tool prefix, account
// paths, order source and mandate decider on the wire) and its display name come from the
// hosting Worker's settings at /api/config, so this open code names no partner. Without one
// (a self-hosted Studio, the mock engine), partner features stay hidden.
export interface Partner {
  id: string;
  name: string;
}

let current: Partner | null = null;

export function getPartner(): Partner | null {
  return current;
}

/** The partner's display name, or a generic word when none is set up. */
export function partnerName(): string {
  return current?.name ?? "Partner";
}

/** The partner's id on the wire; "" when none is set up. */
export function partnerId(): string {
  return current?.id ?? "";
}

/** A hub tool of the partner, for example `tool("get_signals")`. */
export function partnerTool(name: string): string {
  return `${partnerId()}_${name}`;
}

const ID = /^[a-z][a-z0-9]{1,31}$/;

/** Reads /api/config once at start; a missing or malformed answer leaves no partner. */
export async function loadPartner(fetcher: typeof fetch = fetch): Promise<Partner | null> {
  try {
    const r = await fetcher("/api/config", { credentials: "same-origin" });
    const j = r.ok ? ((await r.json()) as { partner?: { id?: unknown; name?: unknown } }) : {};
    const p = j.partner;
    current =
      p && typeof p.id === "string" && ID.test(p.id) && typeof p.name === "string" && p.name
        ? { id: p.id, name: p.name.slice(0, 60) }
        : null;
  } catch {
    current = null;
  }
  return current;
}

/** Tests only. */
export function setPartner(p: Partner | null): void {
  current = p;
}

/** An order source as the Studio names it, from the wire: the partner's id reads as "partner". */
export function sourceOf(wire: unknown): unknown {
  return current && wire === current.id ? "partner" : wire;
}

/** An order source on the wire: "partner" goes out as the partner's id. */
export function wireSource<T extends string>(s: T): string {
  return s === "partner" ? partnerId() || "partner" : s;
}
