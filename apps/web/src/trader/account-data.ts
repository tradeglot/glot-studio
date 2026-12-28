// What the Account section shows (C21–C23), read from TradeGlot ID through the Studio's
// `/api/account/*` proxy. Signed out, or when ID is unreachable, the reads give empty answers and
// the section shows the paper account only. Reads only, except the sharing switches, the key vault
// and removing a connection, which the views call through `accountApi` themselves.
import { loadAccount, type AccountState } from "../account/account";
import { accountApi } from "../account/api";
import { parseAlertData } from "./alert-source";
import {
  countryOf,
  hasMandate,
  parsePartners,
  parseShares,
  parseVenues,
  realOnIn,
  type IdVenue,
  type Shares,
} from "./venues";
import { parseEarly, type Early } from "./machines";
import { parseOwnAi, type OwnAi } from "./own-ai";
import { partnerId } from "../partner";
import { parseMt5Login, type Mt5Login } from "./mt5-login";
import { parsePassAccounts, realOrdersIn, type PassAccount } from "./pass-accounts";
import { parseTerminals, type Terminal } from "./terminals";

/** Default origin of TradeGlot ID when `/api/me` does not name one. */
export const ID_ORIGIN = "https://id.tradeglot.com";

export interface AccountData {
  state: AccountState;
  signedIn: boolean;
  idOrigin: string;
  /** Sign-in providers linked to the account, e.g. ["google"]. */
  methods: string[];
  passkeys: number;
  country: string | null;
  /** True when the person's country has a real-money level on (never used for orders here). */
  realOn: boolean;
  venues: IdVenue[];
  /** Whether real orders are on in the person's country; null when not known (the signing page asks). */
  realOrders: boolean | null;
  /** FxBookCopy accounts opened with an ID and a pass. */
  passAccounts: PassAccount[];
  /** MT5 demo accounts signed in to with number and password. */
  mt5: Mt5Login;
  /** MT5 terminals linked through the GlotLink EA. */
  terminals: Terminal[];
  partners: string[];
  shares: Shares;
  mandate: boolean;
  /** True when the person has an address for TradingView alerts. */
  alerts: boolean;
  /** The "Run AI on my machine" switch; null for people without a Glot Local license. */
  ownAi: OwnAi | null;
  /** The free trial on the person's own machine; null when this server does not offer it. */
  early: Early | null;
}

const quiet = async <T>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch {
    return null;
  }
};

/** What is switched on in a country (`GET /countries/:CC`), or null when not known. */
export async function countryLevels(country: string | null, origin: string): Promise<unknown> {
  if (!country) return null;
  try {
    const r = await fetch(new URL(`/countries/${country}`, origin));
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

export async function loadAccountData(): Promise<AccountData> {
  const state = await loadAccount();
  const idOrigin = state.signInOrigin ?? ID_ORIGIN;
  const empty: AccountData = {
    state,
    signedIn: state.user !== null,
    idOrigin,
    methods: [],
    passkeys: 0,
    country: null,
    realOn: false,
    realOrders: null,
    passAccounts: [],
    mt5: parseMt5Login(null),
    venues: [],
    terminals: [],
    partners: [],
    shares: parseShares(null),
    mandate: false,
    alerts: false,
    ownAi: null,
    early: null,
  };
  if (!state.user) return empty;
  const [
    ids,
    profile,
    venues,
    partners,
    shares,
    mandates,
    alerts,
    terminals,
    own,
    pass,
    mt5,
    early,
  ] = await Promise.all([
    quiet(
      accountApi<{ identities?: { provider?: unknown }[]; passkeys?: unknown }>(
        "account/identities",
      ),
    ),
    quiet(accountApi("account/profile")),
    quiet(accountApi("account/venues")),
    quiet(accountApi("account/partners")),
    quiet(accountApi(`account/partners/${partnerId() || "none"}/shares`)),
    quiet(accountApi("account/mandates")),
    quiet(accountApi("account/alert-source")),
    quiet(accountApi("account/terminals")),
    quiet(accountApi("account/own-ai")),
    quiet(accountApi("account/pass-accounts")),
    quiet(accountApi("account/mt5-accounts")),
    quiet(accountApi("account/local/early")),
  ]);
  const country = countryOf(profile);
  const levels = await countryLevels(country, idOrigin);
  return {
    ...empty,
    methods: (ids?.identities ?? []).flatMap((i) =>
      typeof i.provider === "string" ? [i.provider] : [],
    ),
    passkeys: typeof ids?.passkeys === "number" ? ids.passkeys : 0,
    country,
    realOn: realOnIn(levels),
    realOrders: levels ? realOrdersIn(levels) : null,
    passAccounts: parsePassAccounts(pass),
    mt5: parseMt5Login(mt5),
    venues: parseVenues(venues),
    terminals: parseTerminals(terminals),
    partners: parsePartners(partners),
    shares: parseShares(shares),
    mandate: hasMandate(mandates),
    alerts: Boolean(parseAlertData(alerts)?.source),
    ownAi: parseOwnAi(own),
    early: parseEarly(early),
  };
}

/** Human name of a sign-in provider. */
export function providerName(p: string): string {
  const names: Record<string, string> = { google: "Google", github: "GitHub", email: "email" };
  return names[p] ?? p;
}

/** The country's name in the interface language, else its code. */
export function countryName(code: string, lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
