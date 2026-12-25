// My machines (`#node`): the person's own machines that run the assistant, the switch that uses them, and
// sharing. While a machine is being added it is read again every few seconds.
import { accountApi } from "../../account/api";
import { getLang, t } from "../../i18n";
import {
  joinEarly,
  listMachines,
  parseEarly,
  readPoints,
  stageOf,
  type Early,
  type Machine,
  type Points,
} from "../../trader/machines";
import { parseOwnAi, type OwnAi } from "../../trader/own-ai";
import { h } from "../dom";
import { card } from "../portfolio/parts";
import { LiveView } from "./live";
import { AddMachine } from "./machine-add";
import { errorText, machineCard } from "./machine-card";
import { ownAiCard } from "./own-ai-card";
import { NODE_HASH } from "./sections";

const SOON_MS = 5000;

interface Data {
  early: Early | null;
  machines: Machine[];
  own: OwnAi | null;
  points: Points;
}

export class MachinesView extends LiveView<Data> {
  private adding: AddMachine | null = null;

  protected async load(): Promise<Data> {
    const [early, machines, own, points] = await Promise.all([
      accountApi("account/local/early"),
      listMachines(),
      accountApi("account/own-ai"),
      readPoints(),
    ]);
    return { early: parseEarly(early), machines, own: parseOwnAi(own), points };
  }

  protected override pace(): number {
    const busy =
      this.adding ||
      this.data?.machines.some((m) => ["engine", "download", "measure"].includes(stageOf(m)));
    return busy ? SOON_MS : super.pace();
  }

  protected override paint(): void {
    if (this.adding && this.data) this.adding.update(this.data.machines);
    else super.paint();
  }

  protected draw(d: Data): (Node | null)[] {
    if (d.early?.state === "none" && !d.own?.licensed) return [this.invite()];
    const again = () => void this.read();
    return [
      this.head(d),
      d.own ? ownAiCard(d.own, d.early?.state !== "active", again) : null,
      ...d.machines.map((m) => machineCard(m, again)),
      d.machines.length || d.points.points || d.points.held ? this.points(d.points) : null,
      d.machines.length ? h("p", { class: "muted" }, t("mach.check.note")) : null,
    ];
  }

  private points(p: Points): HTMLElement {
    return h(
      "a",
      { class: "pf-card node-link", href: `${NODE_HASH}/points` },
      h("b", {}, t("mach.points")),
      h("span", { class: "node-link-value" }, (p.points + p.held).toLocaleString("en-US")),
      h("span", { class: "muted" }, t("mach.points.open")),
    );
  }

  private head(d: Data): HTMLElement {
    const date = new Date(d.early?.endsAt ?? 0).toLocaleDateString(
      getLang() === "vi" ? "vi-VN" : "en-US",
      { day: "numeric", month: "long", year: "numeric" },
    );
    const state = d.own?.licensed && d.early?.state !== "active" ? null : d.early?.state;
    const line = [
      state === "active" ? t("mach.trial", { date }) : "",
      state === "ended" ? t("mach.ended", { date }) : "",
      d.machines.length || state === "ended" ? "" : t("mach.empty"),
    ];
    return h(
      "div",
      { class: "mach-head" },
      h("p", {}, line.filter(Boolean).join(" ")),
      state === "active"
        ? h(
            "button",
            {
              type: "button",
              class: d.machines.length ? "btn" : "btn btn-primary",
              id: "mach-add",
              onclick: () => this.add(),
            },
            t("mach.add"),
          )
        : null,
    );
  }

  private add(): void {
    this.adding = new AddMachine(this.data!.machines, () => {
      this.adding = null;
      this.redraw();
      document.getElementById("mach-add")?.focus();
      void this.read();
    });
    this.el.replaceChildren(this.adding.el);
    document.getElementById("mach-back")?.focus();
    void this.read();
  }

  private invite(): HTMLElement {
    const c = card("mach-invite", t("mach.invite.title"));
    const code = h("input", {
      class: "ac-input",
      id: "mach-code",
      autocomplete: "off",
      required: true,
      maxlength: 20,
    });
    const failed = h("p", { class: "ac-refuse", role: "status" });
    const join = (e: Event) => {
      e.preventDefault();
      failed.textContent = "";
      joinEarly(code.value.trim()).then(
        () => this.read(),
        (x: unknown) => (failed.textContent = errorText(x)),
      );
    };
    c.body.append(
      h("p", {}, t("mach.invite.text")),
      h(
        "form",
        { class: "mach-form", onsubmit: join },
        h("label", { for: "mach-code" }, t("mach.invite.label")),
        code,
        h("button", { type: "submit", class: "btn btn-primary" }, t("mach.invite.join")),
      ),
      failed,
    );
    return c.el;
  }
}
