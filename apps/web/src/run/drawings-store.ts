// The user's chart drawings, kept in this browser per chart source: a data file path, or a live
// market value (`live:<source>:<symbol>`), so each symbol and source has its own drawings. They
// are in price and time, so the same drawings show on every timeframe. The measure tool is never
// saved.
import { validDrawings, type Drawing } from "@glot-studio/chart";

const PREFIX = "glot-studio.drawings:";

export function drawingsKey(source: string): string {
  return PREFIX + source;
}

export function loadDrawings(
  source: string,
  storage: Pick<Storage, "getItem"> = localStorage,
): Drawing[] {
  if (!source) return [];
  try {
    return validDrawings(JSON.parse(storage.getItem(drawingsKey(source)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveDrawings(
  source: string,
  list: Drawing[],
  storage: Pick<Storage, "setItem" | "removeItem"> = localStorage,
): void {
  if (!source) return;
  try {
    const saved = list
      .filter((d) => d.kind !== "measure")
      .map((d) => ({
        id: d.id,
        kind: d.kind,
        points: d.points.map((p) => ({ time: p.time, price: p.price })),
        ...(d.extend ? { extend: true } : {}),
        ...(d.hidden ? { hidden: true } : {}),
      }));
    if (saved.length) storage.setItem(drawingsKey(source), JSON.stringify(saved));
    else storage.removeItem(drawingsKey(source));
  } catch {
    // storage full or blocked: drawings stay for this session only
  }
}
