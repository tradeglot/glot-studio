// Status bar (design §4.6.1): engine version, problems, cursor position, storage.
import { t } from "../i18n";
import { clear, h } from "./dom";

export interface StatusState {
  engine: string;
  engineOk: boolean;
  errors: number;
  warnings: number;
  line: number;
  col: number;
  storage: string;
}

export class StatusBar {
  state: StatusState = {
    engine: t("engine.starting"),
    engineOk: false,
    errors: 0,
    warnings: 0,
    line: 1,
    col: 1,
    storage: "",
  };
  constructor(private readonly host: HTMLElement) {
    this.render();
  }

  set(patch: Partial<StatusState>): void {
    this.state = { ...this.state, ...patch };
    this.render();
  }

  private render(): void {
    const s = this.state;
    clear(this.host);
    this.host.append(
      h(
        "span",
        { class: s.engineOk ? "status-item" : "status-item warn", "data-status": "engine" },
        s.engine,
      ),
      h(
        "span",
        { class: "status-item", "data-status": "problems" },
        t("problems.count", { errors: s.errors, warnings: s.warnings }),
      ),
      h("span", { class: "spacer" }),
      ...(s.storage ? [h("span", { class: "status-item" }, s.storage)] : []),
      h(
        "span",
        { class: "status-item", "data-status": "position" },
        t("status.position", { line: s.line, col: s.col }),
      ),
    );
  }
}
