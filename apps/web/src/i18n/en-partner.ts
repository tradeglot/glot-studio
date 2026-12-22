// English strings for partner strategy sessions in the Automation section (ui/auto/partner-picker.ts,
// session form, running view); spread into `en`.
export const enPartner = {
  "auto.decider.partner": "Partner strategy",
  "auto.view.partner": "Partner strategy {id}",
  "auto.partner.kindNote": "signals from a linked partner; each one becomes a paper order draft",
  "auto.partner.strategy": "Partner strategy",
  "auto.partner.choose": "Choose a strategy",
  "auto.partner.note":
    "Partner signals are third-party analytics, not advice. Every order still passes your money rules, and only the timeframes the strategy serves can be chosen.",
  "auto.partner.none": "The partner lists no strategies right now.",
  "auto.partner.state.loading": "Reading the partner's strategies…",
  "auto.partner.state.accountsOff":
    "Accounts are off on this Studio, so partner strategies cannot be used.",
  "auto.partner.state.signedOut": "Sign in to choose a partner strategy.",
  "auto.partner.state.notLinked": "Link the partner to your TradeGlot account first.",
  "auto.partner.state.sharingOff": "Sharing with the partner is off.",
  "auto.partner.state.rulesOff":
    "A partner session sizes orders with your money rules, so sharing your money rules with the partner must be on.",
  "auto.partner.state.error": "The partner's strategies could not be read.",
  "auto.partner.openAccount": "Open sharing switches in Account",
  "auto.partner.retry": "Try again",
  "auto.partner.mandateNone":
    "You have no signed A3 limits for partner signals on {symbol}, so an A3 session cannot start.",
  "auto.problem.strategy": "Choose a partner strategy.",
  "auto.partner.err.sharing":
    "Turn on sharing your money rules with the partner first; partner sessions size orders with them.",
  "auto.partner.err.unknown": "The partner does not offer this strategy any more. Choose another.",
  "auto.partner.err.timeframe": "This strategy does not serve that timeframe. It serves: {tfs}.",
  "auto.partner.err.signals":
    "The partner's signals for this symbol could not be read, so the session did not start.",
  "auto.partner.err.unavailable": "The partner is not answering right now. Try again later.",
};
