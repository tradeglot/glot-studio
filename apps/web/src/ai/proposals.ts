// Checks the assistant's changes before the user sees them: the compiler runs on a draft copy,
// and code with errors goes back to the model instead of into a diff.
import type { CheckDiagnostic, EngineClient, ExplainResult } from "@glot-studio/engine-client";
import { getLang } from "../i18n";
import { normalize, nameTaken } from "../workspace/workspace";

export interface ProposedEdit {
  path: string;
  summary: string;
  before: string;
  after: string;
  /** The file does not exist yet: accepting creates it. */
  created?: boolean;
  /** Compile errors left after the model's last try; the user is told before accepting. */
  errors?: string[];
  /** What the whole new content does, in words the engine read from the code, not the model's. */
  explained?: ExplainResult;
}

/** Times code with errors goes back to the model; after that the user sees it, marked. */
export const MAX_RETURNS = 2;
const MAX_LISTED = 8;

interface Draft {
  text: string;
  /** The project file the draft was made from; a later edit by the user makes it out of date. */
  base: string | undefined;
}

export class Proposals {
  private drafts = new Map<string, Draft>();
  private returns = new Map<string, number>();

  constructor(
    private readonly files: ReadonlyMap<string, string>,
    private readonly engine: EngineClient | null,
    private readonly show: (edit: ProposedEdit) => void,
  ) {}

  /** A new request: earlier failed tries no longer count, and their drafts are gone. */
  begin(): void {
    this.drafts.clear();
    this.returns.clear();
  }

  /** The model's own draft of `path` that did not compile, if it is still up to date. */
  draft(path: string): string | undefined {
    const d = this.drafts.get(path);
    return d && d.base === this.files.get(path) ? d.text : undefined;
  }

  /** Compiles `text` as the new content of `path`, then shows it, or throws the errors. */
  async submit(rawPath: string, summary: string, text: string): Promise<unknown> {
    const path = this.files.has(rawPath) ? rawPath : this.newPath(rawPath);
    const base = this.files.get(path);
    if (text === base) throw new Error("the content is unchanged");
    const found = path.endsWith(".glot") ? await this.check(path, text) : null;
    const errors = (found ?? []).filter((d) => d.severity === "error").map(describe);
    const tries = this.returns.get(path) ?? 0;
    if (errors.length > 0 && tries < MAX_RETURNS) {
      this.returns.set(path, tries + 1);
      this.drafts.set(path, { text, base });
      throw new Error(
        `Not shown to the user: the code has ${errors.length} compile error(s). It is kept as a draft of \`${path}\`: fix it with apply_edit on that path (only the wrong lines), without asking the user.\n${list(errors)}`,
      );
    }
    this.drafts.delete(path);
    this.returns.delete(path);
    const explained = found && !errors.length ? await this.explain(path, text) : null;
    this.show({
      path,
      summary,
      before: base ?? "",
      after: text,
      ...(base === undefined ? { created: true } : {}),
      ...(errors.length ? { errors } : {}),
      ...(explained ? { explained } : {}),
    });
    return {
      path,
      status: `shown to the user as ${base === undefined ? "a new file" : "a diff"}; not saved until they accept`,
      compile: !found
        ? "not checked"
        : errors.length
          ? `still has errors; tell the user plainly: ${list(errors)}`
          : "no errors",
    };
  }

  private newPath(raw: string): string {
    const path = normalize(raw);
    if (!path || !path.endsWith(".glot"))
      throw new Error(
        `\`${raw}\` is not in the project; a new file needs a path like src/name.glot`,
      );
    if (nameTaken(this.files.keys(), path))
      throw new Error(`a file named like \`${path}\` exists already; choose another name`);
    return path;
  }

  /** Diagnostics of `text`, checked beside the real file; null when the engine cannot tell. */
  async check(path: string, text: string): Promise<CheckDiagnostic[] | null> {
    const found = await this.onCopy(path, text, (engine, copy) => engine.check([copy]));
    return found && found.diagnostics.map((d) => ({ ...d, file: path }));
  }

  /** The code in plain words; null with an engine that has no `compile/explain`. */
  private explain(path: string, text: string): Promise<ExplainResult | null> {
    return this.onCopy(path, text, (engine, copy) => engine.explain(copy, getLang()));
  }

  /** `ask` about a copy of `text` beside the real file, removed again; null when it fails. */
  private async onCopy<T>(
    path: string,
    text: string,
    ask: (engine: EngineClient, copy: string) => Promise<T>,
  ): Promise<T | null> {
    if (!this.engine) return null;
    const dir = path.slice(0, path.lastIndexOf("/") + 1);
    const copy = `${dir}.ai-draft.glot`;
    try {
      await this.engine.filesChanged([{ path: copy, content: text }]);
      return await ask(this.engine, copy);
    } catch {
      return null;
    } finally {
      await this.engine.filesChanged([{ path: copy, deleted: true }]).catch(() => undefined);
    }
  }
}

function describe(d: CheckDiagnostic): string {
  return `line ${d.range.startLine}: ${d.code} ${d.message}`;
}

function list(errors: string[]): string {
  const more = errors.length - MAX_LISTED;
  return errors.slice(0, MAX_LISTED).join("\n") + (more > 0 ? `\n(and ${more} more)` : "");
}
