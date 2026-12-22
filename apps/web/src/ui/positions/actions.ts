// What the buttons of the positions tables do, shared by the panel under the chart and the
// Portfolio section: close all or part of a position, stop to the entry, cancel. Paper account only.
import { t } from "../../i18n";
import { fmtPrice } from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import { firstFailure } from "../ticket/gate-box";
import { toast } from "../toast";
import type { TableContext } from "./tables";

type Actions = Pick<TableContext, "scale" | "quote" | "close" | "breakEven" | "cancel">;

export function positionActions(session: PaperSession): Actions {
  const account = session.account;
  return {
    scale: (s) => session.scale(s),
    quote: (s) => account.quote(s),
    close: (id, lots) => {
      const r = account.close(id, lots);
      if (!r.ok) toast(t(`trader.positions.closeError.${r.error ?? "notOpen"}`), "problem");
    },
    breakEven: (id) => {
      const p = account.state().positions.find((x) => x.id === id);
      if (!p) return;
      const { entry, symbol } = p;
      const scale = session.scale(symbol);
      const r = account.modify(id, { sl: entry });
      if (r.ok) toast(t("trader.positions.evenDone", { price: fmtPrice(entry, scale) }));
      else toast((r.gate && firstFailure(r.gate, scale)) ?? t("trader.lines.refused"), "problem");
    },
    cancel: (id) => void account.cancel(id),
  };
}
