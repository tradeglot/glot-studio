// Requests from the panel to the background worker, the only writer of the alert list.
import type { Timeframe } from "@glot-studio/data-feed";
import type { Alert } from "./alerts";
import type { Watch } from "./signals";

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

/** Requests about signals, answered by signal-worker.ts. */
export type HubRequest =
  | { type: "hub/partner" }
  | { type: "hub/sign-in" }
  | { type: "hub/sign-out" }
  | { type: "hub/offer" }
  | { type: "hub/signals"; symbol: string; timeframe: Timeframe }
  | { type: "hub/watch"; watch: Watch }
  | { type: "hub/unwatch"; id: string };

export type HubReply = { ok: true; value: unknown } | { ok: false; error: string };

/** The worker's answer; throws with its reason when it failed. */
export async function ask<T>(r: HubRequest): Promise<T> {
  const reply = (await chrome.runtime.sendMessage(r)) as HubReply;
  if (!reply.ok) throw new Error(reply.error);
  return reply.value as T;
}

export const send = (r: Request): Promise<unknown> => chrome.runtime.sendMessage(r);
