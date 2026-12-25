// Broker demo, Reports: CSV files made from the sample data, and the audit log of the demo.
import { exposureCsv, marginCsv } from "../../broker/model";
import { t } from "../../i18n";
import { h } from "../dom";
import { button, card, note, table, type Render } from "./parts";

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const renderReports: Render = (host, ctx) => {
  const files = [
    { id: "net", name: "sample-net-position.csv", text: () => exposureCsv(ctx.demo) },
    { id: "margin", name: "sample-margin-levels.csv", text: marginCsv },
  ] as const;
  host.append(
    card(
      t("broker.reports.files"),
      null,
      h(
        "ul",
        { class: "bk-files" },
        ...files.map((f) =>
          h(
            "li",
            {},
            h(
              "div",
              {},
              h("b", {}, t(`broker.reports.${f.id}`)),
              h("p", {}, t(`broker.reports.${f.id}.text`)),
            ),
            button(
              t("broker.reports.download"),
              () => {
                download(f.name, f.text());
                ctx.demo.log("report", f.name);
              },
              { "data-report": f.id },
            ),
          ),
        ),
      ),
    ),
    card(
      t("broker.audit.title"),
      null,
      table(
        t("broker.audit.title"),
        [
          { label: t("broker.audit.time") },
          { label: t("broker.audit.who") },
          { label: t("broker.audit.what") },
          { label: t("broker.audit.detail") },
        ],
        ctx.demo.audit.map((a) => [
          a.time,
          t(`broker.audit.who.${a.who}`),
          t(`broker.audit.kind.${a.kind}`),
          a.detail || "—",
        ]),
      ),
      note(t("broker.audit.note")),
    ),
  );
};
