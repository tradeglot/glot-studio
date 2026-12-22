// Requests from the panel to the background worker, the only writer of the alert list.
import type { Alert } from "./alerts";

export type Request =
  | { type: "alert/add"; alert: Alert }
  | { type: "alert/remove"; id: string }
  /** `side`: which side of the price a price level is on now. */
  | { type: "alert/switch"; id: string; on: boolean; side?: "above" | "below" };

/** From the background to an open panel: the toolbar button was pressed, so the current tab's
 * address can be read now. */
export interface TabGranted {
  type: "tab/granted";
}

export const send = (r: Request): Promise<unknown> => chrome.runtime.sendMessage(r);
