// Whether this browser offers the Node workspace (small and free of other imports: `roles.ts` asks before
// anything is drawn). It is open by invitation, so it is offered once a person has followed a link to it.
import { nodeSection } from "./sections";

const KEY = "glot-studio.node";

export const nodeAsked = (): boolean => nodeSection(location.hash) !== null;

export function nodeOffered(): boolean {
  if (nodeAsked()) return true;
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Kept after the workspace answered; forgotten when this Studio does not have it. */
export function keepNode(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: offered by its address only
  }
}
