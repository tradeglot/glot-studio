// Broker demo, Clients: accounts by number only, search, filters and one account's details.
import { CLIENTS, TOTALS, type Client } from "../../broker/data";
import { filterClients, marginState, type ClientFilter } from "../../broker/model";
import { t } from "../../i18n";
import { clear, h } from "../dom";
import { button, card, dir, money, note, pill, signed, table, type Render } from "./parts";

const FILTERS: readonly ClientFilter[] = ["all", "margin", "verify", "demo"];
const isFilter = (v: string | undefined): v is ClientFilter => FILTERS.some((f) => f === v);

const margin = (c: Client) =>
  c.margin === null ? "—" : h("span", { "data-margin": marginState(c.margin) }, `${c.margin}%`);

export const renderClients: Render = (host, ctx, view) => {
  const state = ctx.demo.list;
  if (isFilter(view)) Object.assign(state, { query: "", filter: view, account: null });
  const list = h("div", {});
  const detail = h("div", { class: "bk-detail", "aria-live": "polite" });
  const search = h("input", {
    type: "search",
    class: "bk-input",
    value: state.query,
    "data-search": "clients",
    placeholder: t("broker.clients.search"),
    "aria-label": t("broker.clients.search"),
    oninput: () => {
      state.query = search.value;
      draw();
    },
  });
  const chips = FILTERS.map((f) =>
    h(
      "button",
      {
        type: "button",
        class: "bk-chip",
        "data-filter": f,
        onclick: () => {
          state.filter = f;
          draw();
        },
      },
      t(`broker.clients.filter.${f}`),
    ),
  );

  const kind = (c: Client) => pill(t(`broker.clients.kind.${c.kind}`));

  function open(c: Client): void {
    state.account = c.account;
    clear(detail);
    const urgent = marginState(c.margin) === "urgent";
    const sent = ctx.demo.noticed.has(c.account);
    detail.append(
      card(
        t("broker.clients.account", { account: c.account }),
        kind(c),
        h(
          "dl",
          { class: "bk-facts" },
          h("dt", {}, t("broker.col.country")),
          h("dd", {}, c.country),
          h("dt", {}, t("broker.col.equity")),
          h("dd", { class: "num" }, money(c.equity)),
          h("dt", {}, t("broker.col.pl")),
          h("dd", { class: "num", "data-dir": dir(c.openPl) }, signed(c.openPl, 2)),
          h("dt", {}, t("broker.col.margin")),
          h("dd", { class: "num" }, margin(c)),
          h("dt", {}, t("broker.col.verified")),
          h("dd", {}, t(`broker.verified.${c.verified}`)),
        ),
        note(t("broker.clients.detail.note")),
        urgent && !sent
          ? button(t("broker.notice.draft"), () =>
              ctx.ask({ kind: "notice", accounts: [c.account] }),
            )
          : null,
        sent ? note(t("broker.clients.noticed")) : null,
      ),
    );
  }

  function draw(): void {
    for (const b of chips)
      b.setAttribute("aria-pressed", String(b.dataset.filter === state.filter));
    const rows = filterClients(state.query, state.filter);
    clear(list);
    list.append(
      rows.length
        ? table(
            t("broker.section.clients"),
            [
              { label: t("broker.col.account") },
              { label: t("broker.col.kind") },
              { label: t("broker.col.country") },
              { label: t("broker.col.equity"), num: true },
              { label: t("broker.col.pl"), num: true },
              { label: t("broker.col.margin"), num: true },
              { label: t("broker.col.verified") },
            ],
            rows.map((c) => [
              h(
                "button",
                {
                  type: "button",
                  class: "bk-link",
                  "data-account": c.account,
                  onclick: () => open(c),
                },
                `#${c.account}`,
              ),
              kind(c),
              c.country,
              money(c.equity),
              h("span", { "data-dir": dir(c.openPl) }, signed(c.openPl, 2)),
              margin(c),
              t(`broker.verified.${c.verified}`),
            ]),
          )
        : note(t("broker.clients.empty")),
      note(
        t("broker.clients.shown", {
          n: rows.length,
          all: CLIENTS.length,
          total: TOTALS.activeToday.toLocaleString("en-US"),
        }),
      ),
    );
  }

  host.append(
    h("div", { class: "bk-toolbar" }, search, h("div", { class: "bk-chips" }, ...chips)),
    h("div", { class: "bk-split" }, card(t("broker.clients.title"), null, list), detail),
  );
  draw();
  const shown = CLIENTS.find((c) => c.account === state.account);
  open(shown ?? filterClients("", state.filter)[0] ?? CLIENTS[0]!);
};
