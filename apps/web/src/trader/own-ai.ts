// "Run AI on my machine" for Glot Local owners: what TradeGlot ID answers at `/api/account/own-ai`.
// While it is on, chat and command reading run on the person's own machine and nowhere else.
export interface OwnMachine {
  name: string;
  online: boolean;
}
export interface OwnAi {
  on: boolean;
  /** Null when the license server did not answer. */
  licensed: boolean | null;
  machines: OwnMachine[];
}

/** The answer checked, or null when there is nothing to show: no license and the switch is off. */
export function parseOwnAi(v: unknown): OwnAi | null {
  const r = (v ?? {}) as Record<string, unknown>;
  const on = r.on === true;
  if (!on && r.licensed !== true) return null;
  return {
    on,
    licensed: typeof r.licensed === "boolean" ? r.licensed : null,
    machines: (Array.isArray(r.machines) ? r.machines : []).flatMap((m: unknown) => {
      const { name, online } = (m ?? {}) as Record<string, unknown>;
      return typeof name === "string" ? [{ name: name.slice(0, 60), online: online === true }] : [];
    }),
  };
}

/** What stands in the way right now; "ready" when a machine can answer. */
export function ownAiState(a: OwnAi): "unknown" | "ended" | "noMachine" | "offline" | "ready" {
  if (a.licensed === null) return "unknown";
  if (!a.licensed) return "ended";
  if (!a.machines.length) return "noMachine";
  return a.machines.some((m) => m.online) ? "ready" : "offline";
}
