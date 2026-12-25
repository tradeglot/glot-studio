// Whether this browser has the Broker demo open (small and free of other imports: `roles.ts` asks
// before anything is drawn).
import { brokerSection } from "./sections";

const KEY = "glot-studio.brokerDemo";

/** True when the address asks for the demo; also remembers it for this browser. */
export function demoAsked(): boolean {
  if (!brokerSection(location.hash)) return false;
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // storage blocked: open for this page only
  }
  return true;
}

export function demoOpen(): boolean {
  if (demoAsked()) return true;
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Forgets the demo; the next start offers the usual roles only. */
export function closeDemo(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.setItem("glot-studio.role", "trader");
  } catch {
    // storage blocked: nothing was kept
  }
}
