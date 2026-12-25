// Short notices at the bottom right (paper fills, refusals). One polite live region for all.
import { h } from "./dom";

let region: HTMLElement | null = null;

/**
 * Shows `text` for a few seconds: "info" for paper trading (teal), "problem" in the sell/problem
 * color, "note" for everything else.
 */
export function toast(text: string, kind: "info" | "problem" | "note" = "info", ms = 4000): void {
  region ??= document.body.appendChild(
    h("div", { class: "toast-region", role: "status", "aria-live": "polite" }),
  );
  const el = h("div", { class: "toast", "data-kind": kind }, text);
  region.append(el);
  while (region.childElementCount > 3) region.firstElementChild?.remove();
  setTimeout(() => el.remove(), ms);
}
