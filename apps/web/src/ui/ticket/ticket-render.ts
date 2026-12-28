// Writes the numbers, the send button and the next step of the order ticket (`ticket.ts`).
import type { Draft, GateResult } from "@glot-studio/paper";
import { t } from "../../i18n";
import { fmtDistance, fmtLots, fmtMoney, moneyAt } from "../../trader/paper-math";
import { rewardRatio } from "../../trader/ticket-quick";
import { firstFailure } from "./gate-box";
import type { TicketDom } from "./ticket-dom";

export interface Computed {
  symbol: string;
  draft: Draft;
  gate: GateResult;
  scale: number;
}

export interface TicketNumbers {
  entry: number | null;
  sl: number | null;
  tp: number | null;
  units: number;
  lots: number | null;
  /** Levels a button wrote, in ATRs and Rs; null for typed or dragged ones. */
  stopAtr: number | null;
  targetR: number | null;
}

/** What to do now, under the send button; empty when the button's own reason says it. */
function nextStep(c: Computed, stopAtr: number | null): string {
  if (c.gate.ok)
    return stopAtr === null
      ? t("trader.ticket.next.send")
      : t("trader.ticket.next.sendAtr", { n: stopAtr });
  const noStop = c.gate.lines.some((l) => l.key === "stop" && l.reason === "missing");
  return noStop && c.gate.entry !== null ? t("trader.ticket.next.side") : "";
}

const press = (row: HTMLElement, n: number | null) => {
  for (const b of row.querySelectorAll<HTMLElement>("[data-n]"))
    b.setAttribute("aria-pressed", String(b.dataset.n === String(n)));
};

export function renderTicket(d: TicketDom, c: Computed, n: TicketNumbers): void {
  const { gate, scale, symbol, draft } = c;
  const { entry, sl, tp, units, lots } = n;
  d.slDist.textContent = sl === null || entry === null ? "" : fmtDistance(sl - entry, scale);
  d.tpDist.textContent = tp === null || entry === null ? "" : fmtDistance(tp - entry, scale);
  d.gate.render(gate, scale);
  const loss = moneyAt(draft.side, entry, sl, lots, units);
  const gain = moneyAt(draft.side, entry, tp, lots, units);
  d.maxLoss.textContent = t("trader.ticket.maxLoss", { amount: fmtMoney(loss, true) });
  d.gain.textContent = t("trader.ticket.gain", { amount: fmtMoney(gain, true) });
  d.maxLoss.hidden = loss === null;
  d.gain.hidden = gain === null;
  const ratio = rewardRatio(loss, gain);
  d.ratio.textContent = ratio === null ? "" : t("trader.ticket.ratio", { r: ratio.toFixed(1) });
  const failed = firstFailure(gate, scale);
  d.hold.setDisabled(failed !== null);
  const action = t(draft.side === "BUY" ? "trader.buy" : "trader.sell");
  d.hold.setLabel(
    failed ?? t("trader.ticket.hold", { side: action, lots: fmtLots(draft.lots), symbol }),
  );
  d.hold.button.dataset.side = draft.side;
  // Written only on change: it is a live region, and quotes arrive several times a second.
  const next = nextStep(c, n.stopAtr);
  if (d.next.textContent !== next) d.next.textContent = next;
  press(d.quickStop, n.stopAtr);
  press(d.quickTarget, n.targetR);
}
