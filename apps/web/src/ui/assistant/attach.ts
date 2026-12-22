// Attachments in the assistant chat, like Claude's "+" button: a picture or screenshot (shrunk here to
// at most 1024 px JPEG), a text document (txt, md, csv, json, Glot or Pine source… first 30,000
// characters) or a https link (the hub opens it and reads its text). They wait as chips above the
// input and go with the next message; nothing is kept after sending. PDF and Office files are not
// read yet: the person gets a note.
import { t } from "../../i18n";
import type { Attachment } from "../../trader/talk";
import { clear, h } from "../dom";

export const MAX_ATTACHMENTS = 4;
const MAX_TEXT = 30_000;
const SIDE = 1024;
const TEXT_EXT =
  /\.(txt|md|markdown|csv|tsv|json|log|html?|xml|ya?ml|ini|glot|pine|mq[45]|py|js|ts)$/i;

/** True for a file read as text: a text type or a known text extension. */
export const isTextFile = (name: string, type: string): boolean =>
  /^text\//.test(type) || /json|xml/.test(type) || TEXT_EXT.test(name);

/** A https link with a host name, else null. */
export function linkOf(raw: string): string | null {
  const s = raw.trim();
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * k);
  canvas.height = Math.round(bitmap.height * k);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

type Item = Attachment & { label: string };

export class Attachments {
  /** Chips of what goes with the next message. */
  readonly chips: HTMLElement;
  private items: Item[] = [];
  private readonly picker: HTMLInputElement;

  constructor(private readonly note: (text: string) => void) {
    this.chips = h("div", { class: "attach-list", hidden: true, "aria-live": "polite" });
    this.picker = h("input", { type: "file", multiple: true, hidden: true }) as HTMLInputElement;
    this.picker.addEventListener("change", () => {
      void this.files(Array.from(this.picker.files ?? []));
      this.picker.value = "";
    });
    this.chips.after(this.picker);
  }

  get count(): number {
    return this.items.length;
  }

  /** Opens the file picker for pictures or documents. */
  pick(kind: "image" | "doc"): void {
    if (!this.picker.isConnected) this.chips.after(this.picker);
    this.picker.accept =
      kind === "image"
        ? "image/*"
        : ".txt,.md,.csv,.tsv,.json,.log,.html,.xml,.yaml,.yml,.glot,.pine,.mq5,.mq4,text/*";
    this.picker.click();
  }

  async files(list: File[]): Promise<void> {
    for (const f of list) {
      if (this.full()) break;
      try {
        if (f.type.startsWith("image/"))
          this.add({ kind: "image", name: f.name, data: await shrink(f), label: f.name });
        else if (isTextFile(f.name, f.type))
          this.add({
            kind: "text",
            name: f.name,
            text: (await f.text()).slice(0, MAX_TEXT),
            label: f.name,
          });
        else this.note(t("assistant.attach.unsupported", { name: f.name }));
      } catch {
        this.note(t("assistant.attach.failed", { name: f.name }));
      }
    }
  }

  /** Adds a link; false when it is not a https address. */
  link(raw: string): boolean {
    const url = linkOf(raw);
    if (!url) return false;
    if (!this.full())
      this.add({ kind: "link", url, label: url.replace(/^https:\/\//, "").slice(0, 60) });
    return true;
  }

  /** What goes with the message, then the list empties. */
  take(): { list: Attachment[]; names: string[] } {
    const names = this.items.map((i) => i.label);
    const list = this.items.map(({ label: _label, ...a }) => a as Attachment);
    this.items = [];
    this.render();
    return { list, names };
  }

  private full(): boolean {
    if (this.items.length < MAX_ATTACHMENTS) return false;
    this.note(t("assistant.attach.tooMany", { n: String(MAX_ATTACHMENTS) }));
    return true;
  }

  private add(item: Item): void {
    this.items.push(item);
    this.render();
  }

  private render(): void {
    clear(this.chips);
    this.chips.hidden = !this.items.length;
    this.items.forEach((item, i) => {
      const thumb =
        item.kind === "image"
          ? h("img", { src: item.data, alt: "" })
          : h("span", { class: "attach-kind" }, item.kind === "link" ? "🔗" : "📄");
      const drop = h(
        "button",
        { type: "button", class: "attach-drop", "aria-label": t("assistant.attach.remove") },
        "×",
      );
      drop.addEventListener("click", () => {
        this.items.splice(i, 1);
        this.render();
      });
      this.chips.append(
        h("span", { class: "attach-chip" }, thumb, h("span", {}, item.label), drop),
      );
    });
  }
}
