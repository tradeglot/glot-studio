// The partner's second opinion inside the verdict card: its verdict, overfitting probability,
// findings, results by market regime, money note and the partner's similar strategies. Labeled as
// analytics, not advice; numbers in the international format.
import { formatPct, formatRatio } from "../backtest/format";
import { t, type MessageKey } from "../i18n";
import { clear, h } from "../ui/dom";
import type { PartnerAnswer, PartnerEvaluation } from "./partner-eval";

const VERDICT = { not_ready: "notReady", needs_work: "needsWork", passes: "passes" } as const;

export function showPartner(host: HTMLElement, a: PartnerAnswer | "loading"): void {
  clear(host);
  host.append(h("h4", {}, t("check.partner.title")));
  if (a === "loading")
    return void host.append(h("p", { class: "muted" }, t("check.partner.loading")));
  if (a.kind !== "ok") {
    host.append(
      h(
        "p",
        { class: "muted", "data-partner": a.kind },
        t(`check.partner.${a.kind}` as MessageKey),
      ),
    );
    return;
  }
  host.append(...body(a.evaluation));
}

function body(e: PartnerEvaluation): HTMLElement[] {
  const v = VERDICT[e.verdict];
  const out: HTMLElement[] = [
    h(
      "p",
      { class: "check-partner-verdict", "data-verdict": v },
      h("strong", {}, t(`check.verdict.${v}` as MessageKey)),
      typeof e.overfit_probability === "number"
        ? ` · ${t("check.partner.overfit", { p: formatPct(e.overfit_probability, 0) })}`
        : "",
    ),
  ];
  if (e.verdict_meaning) out.push(h("p", { class: "muted" }, e.verdict_meaning));
  if (e.findings?.length)
    out.push(
      h(
        "ul",
        { class: "check-findings" },
        ...e.findings.map((f) =>
          h(
            "li",
            { "data-level": f.level },
            h("span", { class: "check-level" }, t(`check.level.${f.level}` as MessageKey)),
            " ",
            f.text,
          ),
        ),
      ),
    );
  if (e.regimes?.length) out.push(regimes(e));
  else if (e.regimes_note) out.push(h("p", { class: "muted" }, e.regimes_note));
  const m = e.money;
  if (m && (m.suggested_risk_pct != null || m.note))
    out.push(
      h(
        "p",
        {},
        m.suggested_risk_pct != null
          ? t("check.partner.risk", {
              risk: formatRatio(m.suggested_risk_pct),
              dd:
                m.worst_case_drawdown_pct != null ? formatRatio(m.worst_case_drawdown_pct, 1) : "—",
            })
          : "",
        m.note ? h("span", { class: "muted" }, ` ${m.note}`) : null,
      ),
    );
  if (e.similar_strategies?.length)
    out.push(
      h(
        "p",
        { class: "muted" },
        t("check.partner.similar"),
        " ",
        e.similar_strategies.map((s) => `${s.display_code} (${s.why})`).join("; "),
      ),
    );
  out.push(
    h(
      "p",
      { class: "check-disclaimer muted" },
      t("check.partner.source", { model: e.model_id ?? "—", at: e.as_of_utc ?? "—" }),
    ),
  );
  return out;
}

function regimes(e: PartnerEvaluation): HTMLElement {
  return h(
    "table",
    { class: "check-table" },
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", {}, t("check.partner.regime")),
        h("th", {}, t("report.trades")),
        h("th", {}, t("report.netProfit")),
        h("th", {}, t("report.profitFactor")),
      ),
    ),
    h(
      "tbody",
      {},
      ...(e.regimes ?? []).map((r) =>
        h(
          "tr",
          {},
          h("th", {}, r.label ?? r.regime),
          h("td", {}, r.trades.toLocaleString("en-US")),
          h(
            "td",
            {},
            Number(r.net).toLocaleString("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            }),
          ),
          h("td", {}, formatRatio(r.profit_factor)),
        ),
      ),
    ),
  );
}
