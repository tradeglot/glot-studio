// The script library's API (`/api/scripts*` on the Studio's own origin): browse shared scripts,
// publish, invite, and run a script whose code is hidden. The server never sends that code; a run
// answers with the plotted values, the drawings and, for a strategy, the backtest report.
import type { DataProfile } from "@glot-studio/engine-client";
import { accountApi, AccountError } from "../account/api";
import type { GlotReport } from "../backtest/report";
import { t, type MessageKey } from "../i18n";
import type { EngineDrawings, PlotInfo } from "@glot-studio/run";

export type Visibility = "open" | "protected" | "invite-only";
export type InputValue = number | string | boolean;

export interface ScriptCard {
  id: string;
  owner: string;
  slug: string;
  title: string;
  description: string;
  tags: string[];
  kind: string;
  visibility: Visibility;
  license: string;
  version: number;
  uses: number;
  status: "active" | "withdrawn" | "disabled";
  statusReason: string | null;
  forkedFrom: { owner: string; slug: string; version: number } | null;
  updatedAt: number;
}

export interface ScriptInput {
  name: string;
  type: string;
  default: InputValue | null;
  min?: number;
  max?: number;
  step?: number;
  choices?: InputValue[];
}

export interface ScriptVersion {
  version: number;
  visibility: Visibility;
  license: string;
  notes: string;
  publishedAt: number;
}

export interface ScriptPage extends ScriptCard {
  mine: boolean;
  inputs: ScriptInput[];
  overlay: boolean;
  versions: ScriptVersion[];
}

export interface Invite {
  id: string;
  who: string;
  createdAt: number;
  expiresAt: number | null;
  lastRunAt: number | null;
}

export interface PublishBody {
  title: string;
  description: string;
  tags: string[];
  visibility: Visibility;
  license?: string;
  notes: string;
  rights: boolean;
  source: string;
}

/** One hosted run. A plot's values are numbers, or text for messages. */
export interface HostedRun {
  ok: boolean;
  kind: string;
  title: string;
  overlay: boolean;
  bars: number;
  plots: (PlotInfo & {
    values: (number | string | null)[];
    colors?: (string | null)[];
  })[];
  drawings: Partial<EngineDrawings>;
  report?: GlotReport;
  error?: { bar: number; code: string } | null;
}

export interface RunRequest {
  symbol: string;
  bars_csv: string;
  inputs: Record<string, InputValue>;
  profile: DataProfile;
}

export const LICENSES = [
  "MPL-2.0",
  "MIT",
  "Apache-2.0",
  "BSD-3-Clause",
  "BSD-2-Clause",
  "GPL-3.0-or-later",
  "GPL-3.0-only",
  "AGPL-3.0-or-later",
  "AGPL-3.0-only",
  "LGPL-3.0-or-later",
  "LGPL-3.0-only",
];

export const REPORT_KINDS = [
  "profit-claims",
  "copied-code",
  "license",
  "signal-selling",
  "spam",
  "impersonation",
  "offensive",
  "other",
] as const;

const at = (id: string, rest = "") => `scripts/i/${id}${rest}`;
const post = <T>(path: string, body: unknown = {}) => accountApi<T>(path, { method: "POST", body });

export const explore = (q: { q: string; kind: string; sort: string; page: number }) =>
  accountApi<{ scripts: ScriptCard[]; more: boolean }>(
    `scripts?${new URLSearchParams({ q: q.q, kind: q.kind, sort: q.sort, page: String(q.page) })}`,
  );
export const mine = () =>
  accountApi<{ name: string | null; own: ScriptCard[]; shared: ScriptCard[] }>("scripts/mine");
export const username = () => accountApi<{ name: string | null }>("scripts/username");
export const setUsername = (name: string) =>
  accountApi<{ name: string }>("scripts/username", { method: "PUT", body: { name } });
export const getScript = (owner: string, slug: string) =>
  accountApi<{ script: ScriptPage }>(`scripts/${owner}/${slug}`).then((r) => r.script);
export const getSource = (s: ScriptCard, opts: { fork?: boolean; version?: number } = {}) => {
  const q = new URLSearchParams();
  if (opts.version) q.set("version", String(opts.version));
  if (opts.fork) q.set("fork", "1");
  return accountApi<{ source: string; license: string }>(
    `scripts/${s.owner}/${s.slug}/source${q.size ? `?${q}` : ""}`,
  );
};
export const publish = (body: PublishBody, id?: string) =>
  post<{ script: ScriptCard }>(id ? at(id, "/versions") : "scripts", body).then((r) => r.script);
export const edit = (id: string, body: Partial<PublishBody> & { confirm?: boolean }) =>
  accountApi<{ script: ScriptCard }>(at(id), { method: "PUT", body }).then((r) => r.script);
export const withdraw = (id: string, restore = false) =>
  post<{ script: ScriptCard; keptDays: number }>(at(id, "/withdraw"), restore ? { restore } : {});
export const invites = (id: string) => accountApi<{ invites: Invite[] }>(at(id, "/invites"));
export const invite = (id: string, who: string, expiresAt: number | null) =>
  post<{ invites: Invite[] }>(at(id, "/invites"), expiresAt ? { who, expiresAt } : { who });
export const uninvite = (id: string, which: string) =>
  accountApi<{ invites: Invite[] }>(at(id, `/invites/${which}`), { method: "DELETE" });
export const run = (id: string, body: RunRequest) =>
  post<{ version: number; run: HostedRun }>(at(id, "/run"), body);
export const countUse = (id: string) => post(at(id, "/use"));
export const report = (id: string, category: string, note: string) =>
  post(at(id, "/report"), { category, note });

const KNOWN: Record<string, MessageKey> = {
  accounts_off: "library.err.off",
  signed_out: "library.err.signedOut",
  not_found: "library.err.notFound",
  email_unverified: "library.err.email",
  publish_limit: "library.err.publishLimit",
  bad_title: "library.err.title",
  text_promise: "library.err.promise",
  text_link: "library.err.link",
  bad_source: "library.err.source",
  "GLT-E1011": "library.err.closedLibrary",
  "GLT-E1012": "library.err.copyleft",
  "GLT-E1013": "library.err.rights",
  closed_expert: "library.err.closedExpert",
  license_mismatch: "library.err.licenseMismatch",
  was_open: "library.err.wasOpen",
  stays_open: "library.err.staysOpen",
  kind_changed: "library.err.kindChanged",
  engine_unavailable: "library.err.engine",
  bad_name: "library.err.badName",
  name_taken: "library.err.nameTaken",
  name_fixed: "library.err.nameFixed",
  bad_person: "library.err.badPerson",
  no_such_name: "library.err.noSuchName",
  too_many_invites: "library.err.tooMany",
  run_limit: "library.err.runLimit",
  report_limit: "library.err.reportLimit",
  withdrawn: "library.err.withdrawn",
  disabled: "library.err.disabled",
  code_hidden: "library.err.hidden",
};

/** What went wrong and what to do, in the interface language. */
export function errorText(e: unknown): string {
  if (!(e instanceof AccountError)) return t("library.err.generic");
  if (e.code === "GLT-E1010") return t("library.err.copied", { original: String(e.body.original) });
  if (e.code === "bad_request") return String(e.body.message ?? t("library.err.generic"));
  if (e.code === "does_not_compile") {
    const d = e.body.diagnostics as { line?: number; code?: string; message?: string }[];
    const first = d?.[0];
    const detail = first ? ` ${[first.code, first.message].filter(Boolean).join(": ")}` : "";
    return t("library.err.compile") + detail;
  }
  return t(KNOWN[e.code] ?? "library.err.generic");
}

export { AccountError };
