// Output view: engine and Studio log lines with local time.
import { t } from "../i18n";
import { h } from "./dom";
import type { PanelView } from "./panel";

export class OutputView implements PanelView {
  readonly id = "output";
  readonly body = h("pre", { class: "output", "aria-live": "polite" });
  title = () => t("panel.output");

  log(line: string): void {
    const now = new Date();
    const stamp = now.toTimeString().slice(0, 8);
    this.body.append(`[${stamp}] ${line}\n`);
    this.body.scrollTop = this.body.scrollHeight;
  }
}
