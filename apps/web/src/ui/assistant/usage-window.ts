// One rolling window of the AI allowance (5 hours or 7 days): name, share used, bar, tokens and when it
// frees up. Shared by the trader chat's usage panel and the code drawer, which spend the same allowance.
import { t } from "../../i18n";
import { whenText } from "../../trader/assistant";
import type { UsageWindow } from "../../trader/talk";
import { h } from "../dom";

/** Share of a window used, 0 to 100; null without a limit. */
export function usedPct(u: UsageWindow): number | null {
  if (u.limit === null) return null;
  return u.limit ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 100;
}

export function usageWindow(name: string, w: UsageWindow): HTMLElement {
  const n = (x: number) => x.toLocaleString("en-US");
  const tokens = (x: number) => t("assistant.usage.tokens", { n: n(x) });
  const pct = usedPct(w);
  const bar = h("div", { class: "usage-bar" }, h("i", {}));
  (bar.firstChild as HTMLElement).style.width = `${pct ?? 0}%`;
  bar.classList.toggle("warn", pct !== null && pct >= 80);
  const sub =
    pct === null
      ? tokens(w.used)
      : `${n(w.used)} / ${tokens(w.limit ?? 0)} · ${t("assistant.usage.frees", { when: w.resetsAt ? whenText(w.resetsAt) : "—" })}`;
  const share =
    pct === null ? t("assistant.usage.noLimit") : t("assistant.usage.pct", { p: String(pct) });
  return h(
    "div",
    { class: "usage-win" },
    h("div", { class: "usage-row" }, h("strong", {}, name), h("span", {}, share)),
    ...(pct === null ? [] : [bar]),
    h("small", { class: "muted" }, sub),
  );
}
