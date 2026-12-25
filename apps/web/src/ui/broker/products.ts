// Broker demo, Products: the server's symbols and which of them people see on TradeGlot.
import { PRODUCTS } from "../../broker/data";
import { t } from "../../i18n";
import { h } from "../dom";
import { card, note, table, type Render } from "./parts";

export const renderProducts: Render = (host, ctx) => {
  host.append(
    card(
      t("broker.products.title"),
      null,
      table(
        t("broker.products.title"),
        [
          { label: t("broker.col.symbol") },
          { label: t("broker.products.group") },
          { label: t("broker.products.server") },
          { label: t("broker.products.spread"), num: true },
          { label: t("broker.products.hours") },
          { label: t("broker.products.shown") },
        ],
        PRODUCTS.map((p) => {
          const box = h("input", {
            type: "checkbox",
            checked: !ctx.demo.hidden.has(p.symbol),
            "data-product": p.symbol,
            "aria-label": t("broker.products.show", { symbol: p.symbol }),
            onchange: () => ctx.demo.setShown(p.symbol, box.checked),
          });
          return [
            p.symbol,
            t(`broker.products.group.${p.group}`),
            h("code", {}, p.serverName),
            p.spread.toLocaleString("en-US"),
            p.hours,
            box,
          ];
        }),
      ),
      note(t("broker.products.note")),
    ),
  );
};
