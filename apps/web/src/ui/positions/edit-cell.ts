// Stop or Target cell as a field (C08, C19): Enter saves through the gate again
// (`PaperAccount.modify`), Esc or leaving the field cancels. Shared by the positions panel and the
// Portfolio orders page; `done` redraws the table.
import { t } from "../../i18n";
import { parseNum } from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import { h } from "../dom";
import { toast } from "../toast";
import { firstFailure } from "../ticket/gate-box";

export function editLevel(
  session: PaperSession,
  id: number,
  field: "sl" | "tp",
  cell: HTMLElement,
  done: () => void,
): boolean {
  const p = session.account.state().positions.find((x) => x.id === id);
  if (!p) return false;
  const label = t(field === "sl" ? "trader.positions.editStop" : "trader.positions.editTarget", {
    symbol: p.symbol,
  });
  const input = h("input", {
    class: "cell-input",
    inputmode: "decimal",
    "aria-label": label,
    value: p[field] === null ? "" : String(p[field]),
  });
  let over = false;
  const finish = () => {
    over = true;
    done();
  };
  input.addEventListener("click", (e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") finish();
    if (e.key !== "Enter") return;
    const text = input.value.trim();
    const value = text === "" ? null : parseNum(text);
    if (text !== "" && value === null)
      return void toast(t("trader.positions.badNumber"), "problem");
    const r = session.account.modify(id, { [field]: value });
    if (!r.ok && r.gate) toast(firstFailure(r.gate, session.scale(p.symbol)) ?? "", "problem");
    finish();
  });
  input.addEventListener("blur", () => !over && finish());
  cell.replaceChildren(input);
  input.focus();
  input.select();
  return true;
}
