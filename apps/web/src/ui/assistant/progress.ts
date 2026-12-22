// What the "thinking" line says while a chat answer forms: the data being read, thinking, or the
// answer written so far (hub live progress, `trader/hub-stream.ts`).
import { t, type MessageKey } from "../../i18n";
import type { TalkProgress } from "../../trader/talk";

const LOOKS: Record<string, MessageKey> = {
  get_quote: "assistant.progress.tool.quote",
  analyze_market: "assistant.progress.tool.candles",
  get_signals: "assistant.progress.tool.signals",
  get_news: "assistant.progress.tool.news",
  get_positions: "assistant.progress.tool.positions",
  show_chart: "assistant.progress.tool.chart",
  draft_order: "assistant.progress.tool.ticket",
};

export function progressText(e: TalkProgress): string {
  if (e.stage === "writing" && e.text) return e.text;
  if (e.stage === "reading" && e.tools?.length) {
    const what = e.tools.map((n) => t(LOOKS[n] ?? "assistant.progress.tool.data")).join(", ");
    return t("assistant.progress.looking", { what });
  }
  if (e.stage === "reading") return t("assistant.progress.reading");
  return t("assistant.talk.thinking");
}
