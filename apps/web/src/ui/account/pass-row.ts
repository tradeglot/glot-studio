// Table row of one FxBookCopy account opened with its ID and a pass: its live view, and a hold to remove it.
import { accountApi } from "../../account/api";
import { t } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import { fmtMoney } from "../../trader/paper-math";
import { PASS_VENUE, passError, type PassAccount } from "../../trader/pass-accounts";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { toast } from "../toast";
import { row, useButton, type ConnectionsDeps } from "./connections";
import { openPassAccount, passBadge } from "./pass-live";

export function passRow(
  a: PassAccount,
  data: AccountData,
  deps: Pick<ConnectionsDeps, "reload" | "use">,
): HTMLElement {
  const name = `FxBookCopy · ${a.no}`;
  const remove = new HoldButton({
    label: t("acct.conn.remove"),
    ms: 1000,
    className: "btn ac-remove",
    onFire: () => {
      accountApi(`account/pass-accounts/${encodeURIComponent(a.no)}`, { method: "DELETE" }).then(
        () => {
          toast(t("acct.pass.removed", { name }));
          deps.reload();
        },
        () => toast(t("acct.conn.removeFailed", { name }), "problem"),
      );
    },
  });
  const view = h(
    "button",
    {
      type: "button",
      class: "btn ac-pass-view",
      "aria-label": t("acct.pass.viewFor", { name }),
      onclick: () => openPassAccount(a, data),
    },
    t("acct.pass.view"),
  );
  const equity = a.equity === null ? "–" : `${fmtMoney(Number(a.equity))} USD`;
  return row(
    `${PASS_VENUE}-${a.no}`,
    name,
    t("acct.pass.what"),
    passBadge(a),
    a.kind === "trade" ? "A2" : "A0",
    a.error ? t(passError(a.error)) : t("acct.pass.rowNote", { equity }),
    h(
      "span",
      { class: "ac-actions" },
      useButton(`${PASS_VENUE}:${a.no}`, name, deps.use),
      view,
      remove.el,
    ),
  );
}
