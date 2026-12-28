// Whether this browser offers the Node workspace (small and free of other imports: `roles.ts` asks before
// anything is drawn). It is offered to everyone, because a person with an invitation has to find the place to
// type its code; only a Studio whose server does not have it stops offering it.
import { nodeSection } from "./sections";

const KEY = "glot-studio.node";

export const nodeAsked = (): boolean => nodeSection(location.hash) !== null;

export function nodeOffered(): boolean {
  if (nodeAsked()) return true;
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

/** Off when this Studio's server does not have the workspace; on again as soon as it answers. */
export function keepNode(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "0");
  } catch {
    // storage blocked: always offered
  }
}
