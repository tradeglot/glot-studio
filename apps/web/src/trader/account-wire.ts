// Account wiring: reads
// the account from TradeGlot ID when the section is first opened, again after a key is saved or a
// connection removed, and on focus while the section is shown. Signed out nothing is asked of ID
// beyond `/api/me`.
import { provideSection } from "../ui/trader-sections";
import type { TraderRail } from "../ui/trader-rail";
import { mountAccountSection, type AccountSection } from "../ui/account/section";
import { loadAccountData } from "./account-data";
import type { OwnWiring } from "./own-wire";
import type { PaperSession } from "./paper-session";

export function wireAccount(deps: {
  rail: TraderRail;
  session: PaperSession;
  own: OwnWiring;
}): void {
  let section: AccountSection | null = null;
  let loading = false;
  const reload = () => {
    if (!section || loading) return;
    loading = true;
    void loadAccountData()
      .then((d) => section?.setData(d))
      .finally(() => (loading = false));
  };
  provideSection("account", (host) => {
    section = mountAccountSection(host, {
      session: deps.session,
      // An account added or removed here changes the picker too.
      reload: () => {
        void deps.own.reload();
        reload();
      },
      use: (key) => void deps.own.use(key),
    });
    reload();
  });
  window.addEventListener("focus", () => deps.rail.current === "account" && reload());
}
