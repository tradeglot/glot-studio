// The order being written, on the chart: its price (limit and stop orders), stop and target as
// lines the person can drag, from the first level typed or pressed until the order is sent or
// cleared. A drag writes the ticket's field; it never sends, and the gate reads the draft again.
import type { PriceLine } from "@glot-studio/chart";
import { t } from "../i18n";
import type { Ticket } from "../ui/ticket/ticket";
import type { ExtraLines } from "./chart-lines";
import { fmtPrice } from "./paper-math";
import type { PaperSession } from "./paper-session";

const FIELD = { "draft:price": "price", "draft:sl": "sl", "draft:tp": "tp" } as const;

export function draftLines(
  ticket: Ticket,
  session: PaperSession,
  paper: () => boolean = () => true,
): ExtraLines {
  return {
    lines: (): PriceLine[] => {
      const d = ticket.drafting;
      if (!d || !paper()) return [];
      const scale = session.scale(d.symbol);
      const out: PriceLine[] = [];
      const add = (id: keyof typeof FIELD, kind: PriceLine["kind"], price?: number) => {
        if (price === undefined) return;
        out.push({
          id,
          price,
          kind,
          side: d.side === "BUY" ? "buy" : "sell",
          draggable: true,
          label: t(`trader.lines.draft.${FIELD[id]}`, { price: fmtPrice(price, scale) }),
        });
      };
      add("draft:price", "pending", d.price);
      add("draft:sl", "stop", d.sl);
      add("draft:tp", "target", d.tp);
      return out;
    },
    subscribe: (fn) => void ticket.onDraft(fn),
    drop: (id, price) => {
      if (!(id in FIELD)) return false;
      ticket.setLevel(FIELD[id as keyof typeof FIELD], price);
      return true;
    },
  };
}
