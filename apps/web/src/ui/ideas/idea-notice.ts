// "Notify me of new ideas": the frames TradeGlot sends notices for, kept on the account, so the phone app
// and this desk show the same choice. Off until the person picks a frame; signed out it only says so.
import { t } from "../../i18n";
import { IDEA_FRAMES } from "../../trader/ideas";
import { h } from "../dom";
import { toast } from "../toast";

export type NoticeApi = (
  path: string,
  init?: { method?: string; body?: unknown },
) => Promise<Record<string, unknown>>;

const PATH = "account/idea-notice";
const framesOf = (body: Record<string, unknown>): string[] =>
  Array.isArray(body.frames) ? body.frames.filter((f): f is string => typeof f === "string") : [];

export class IdeaNotice {
  private frames: string[] | null = null;
  private busy = false;
  private readonly summary = h("summary", {});
  private readonly boxes = IDEA_FRAMES.map((f) =>
    h("input", { type: "checkbox", value: f, onchange: () => void this.save() }),
  );
  readonly el = h(
    "details",
    { class: "idea-notice", hidden: true },
    this.summary,
    h(
      "div",
      { class: "idea-notice-box" },
      h("p", { class: "muted" }, t("ideas.notice.about")),
      ...this.boxes.map((b) => h("label", {}, b, ` ${b.value}`)),
    ),
  );

  constructor(private readonly api: NoticeApi) {}

  /** Reads the choice; signed out or offline the control stays hidden. */
  async load(): Promise<void> {
    if (this.busy) return;
    this.frames = await this.api(PATH).then(framesOf, () => this.frames);
    this.paint();
  }

  private async save(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.paint();
    const frames = this.boxes.filter((b) => b.checked).map((b) => b.value);
    try {
      this.frames = framesOf(await this.api(PATH, { method: "PUT", body: { frames } }));
    } catch {
      toast(t("ideas.notice.failed"), "problem");
    }
    this.busy = false;
    this.paint();
  }

  private paint(): void {
    this.el.hidden = this.frames === null;
    this.boxes.forEach((b) => {
      if (!this.busy) b.checked = this.frames?.includes(b.value) ?? false;
      b.disabled = this.busy;
    });
    this.summary.textContent = this.frames?.length
      ? t("ideas.notice.on", { frames: this.frames.join(", ") })
      : t("ideas.notice.off");
  }
}
