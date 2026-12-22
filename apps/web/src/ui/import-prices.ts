// "Import prices" button and drop target: adds a TradingView or MetaTrader 5 price export to
// the project as data/<name>.csv, normalized for the engine, without leaving the open script.
import { t } from "../i18n";
import { dataName, normalizeBars } from "../workspace/import-csv";
import type { Workspace } from "../workspace/workspace";
import { h } from "./dom";

export function importPrices(
  dropTarget: HTMLElement,
  ws: Workspace,
  onError: (m: string) => void,
  onPrices: (path: string, bars: number) => void,
): HTMLElement {
  const input = h("input", {
    type: "file",
    accept: ".csv,.txt",
    class: "visually-hidden",
    tabindex: "-1",
    "aria-label": t("prices.import"),
    "data-action": "import-prices-file",
  });
  const add = async (file: File) => {
    try {
      const { csv, bars } = normalizeBars(await file.text());
      const path = await ws.create(dataName(file.name, ws.files.keys()), csv, false);
      onPrices(path, bars);
    } catch (e) {
      onError(
        t("prices.failed", { file: file.name, reason: e instanceof Error ? e.message : String(e) }),
      );
    }
  };
  input.addEventListener("change", () => {
    const f = input.files?.[0];
    if (f) void add(f);
    input.value = "";
  });
  dropTarget.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropTarget.classList.add("drop-active");
  });
  dropTarget.addEventListener("dragleave", () => dropTarget.classList.remove("drop-active"));
  dropTarget.addEventListener("drop", (e) => {
    e.preventDefault();
    dropTarget.classList.remove("drop-active");
    const f = e.dataTransfer?.files[0];
    if (f) void add(f);
  });
  return h(
    "div",
    { class: "import-prices" },
    h(
      "button",
      {
        class: "btn btn-small btn-ghost",
        "data-action": "import-prices",
        onclick: () => input.click(),
      },
      t("prices.import"),
    ),
    input,
    h("small", { class: "muted" }, t("prices.hint")),
  );
}
