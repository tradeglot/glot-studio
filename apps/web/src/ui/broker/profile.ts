// Broker demo, Profile: brand with a live preview, public profile, team rights, who answers for what.
import { COUNTRIES } from "../../broker/data";
import { t } from "../../i18n";
import { h } from "../dom";
import { toast } from "../toast";
import { card, note, pill, table, type BrokerContext, type Render } from "./parts";

const COLORS = ["#2266de", "#5b4be0", "#14152b", "#a33a6b"] as const;
const TEAM = ["owner", "risk", "support", "viewer"] as const;
const DUTIES = ["orders", "money", "support", "platform"] as const;

function brand(ctx: BrokerContext): HTMLElement {
  const draft = { ...ctx.demo.profile };
  const logo = h("span", { class: "bk-logo" });
  const shown = h("b", {});
  const address = h("span", { class: "bk-brand-domain" });
  const bar = h(
    "div",
    { class: "bk-brand-bar" },
    logo,
    shown,
    h("span", {}, t("broker.brand.powered")),
  );
  const show = () => {
    logo.textContent = draft.name.trim().charAt(0).toUpperCase() || "?";
    shown.textContent = draft.name;
    address.textContent = draft.domain;
    bar.style.background = draft.color;
  };
  const field = (key: "name" | "domain", max: number) => {
    const input = h("input", {
      class: "bk-input",
      value: draft[key],
      maxlength: max,
      required: true,
      "data-brand": key,
      oninput: () => {
        draft[key] = input.value;
        show();
      },
    });
    return h("label", { class: "bk-field" }, t(`broker.brand.${key}`), input);
  };
  const colors = COLORS.map((c, i) => {
    const input = h("input", {
      type: "radio",
      name: "bk-color",
      checked: c === draft.color,
      "aria-label": t("broker.brand.colorN", { n: i + 1 }),
      onchange: () => {
        draft.color = c;
        show();
      },
    });
    return h("label", { class: "bk-swatch", style: `--swatch:${c}` }, input);
  });
  show();
  return card(
    t("broker.brand.title"),
    null,
    h(
      "form",
      {
        class: "bk-brand",
        onsubmit: (e: Event) => {
          e.preventDefault();
          ctx.demo.saveProfile(draft);
          toast(t("broker.brand.saved"));
        },
      },
      h(
        "div",
        { class: "bk-fields" },
        field("name", 40),
        field("domain", 80),
        h("fieldset", { class: "bk-colors" }, h("legend", {}, t("broker.brand.color")), ...colors),
        h("button", { type: "submit", class: "btn btn-small btn-primary" }, t("broker.brand.save")),
      ),
      h(
        "div",
        { class: "bk-preview", "aria-label": t("broker.brand.preview"), role: "group" },
        bar,
        h(
          "div",
          { class: "bk-preview-body" },
          address,
          h("div", { class: "bk-preview-price" }, "XAUUSD", h("span", {}, "4,116.62")),
          h(
            "div",
            { class: "bk-preview-sides" },
            h("span", { "data-side": "sell" }, t("broker.brand.sell")),
            h("span", { "data-side": "buy" }, t("broker.brand.buy")),
          ),
        ),
      ),
    ),
  );
}

export const renderProfile: Render = (host, ctx) => {
  host.append(
    brand(ctx),
    h(
      "div",
      { class: "bk-two" },
      card(
        t("broker.public.title"),
        pill(t("broker.public.sample")),
        h(
          "dl",
          { class: "bk-facts" },
          h("dt", {}, t("broker.public.entity")),
          h("dd", {}, "Broker A Ltd"),
          h("dt", {}, t("broker.public.regulator")),
          h("dd", {}, t("broker.public.regulator.value")),
          h("dt", {}, t("broker.public.license")),
          h("dd", {}, t("broker.public.license.value")),
          h("dt", {}, t("broker.public.servers")),
          h("dd", {}, "BrokerA-Live, BrokerA-Demo"),
          h("dt", {}, t("broker.public.countries")),
          h("dd", {}, COUNTRIES.join(", ")),
        ),
        note(t("broker.public.note")),
      ),
      card(
        t("broker.duty.title"),
        null,
        table(
          t("broker.duty.title"),
          [{ label: t("broker.duty.what") }, { label: t("broker.duty.who") }],
          DUTIES.map((d) => [
            t(`broker.duty.${d}`),
            d === "platform" ? "TradeGlot" : t("broker.duty.broker"),
          ]),
        ),
      ),
    ),
    card(
      t("broker.team.title"),
      null,
      table(
        t("broker.team.title"),
        [{ label: t("broker.team.role") }, { label: t("broker.team.can") }],
        TEAM.map((r) => [t(`broker.team.${r}`), t(`broker.team.${r}.can`)]),
      ),
      note(t("broker.team.note")),
    ),
  );
};
