// "Import code" button: asks for Pine, MQL5 or MQL4 source, converts it on the conversion
// service, shows source and Glot side by side, and on "Accept into project" opens the Glot
// file in a new tab with the conversion report in the panel.
import type { ConvertResult, ConvertService } from "@glot-studio/engine-client";
import { t } from "../i18n";
import { h } from "../ui/dom";
import type { ConvertView } from "../ui/convert-view";
import type { OutputView } from "../ui/output";
import type { Panel } from "../ui/panel";
import type { Workspace } from "../workspace/workspace";
import { askSource, type SourceInput } from "./dialog";
import { reviewConversion } from "./review";
import { glotName, sourceTitle } from "./service";

export function mountConvert(opts: {
  host: HTMLElement;
  ws: Workspace;
  service: () => Promise<ConvertService>;
  view: ConvertView;
  panel: Panel;
  output: OutputView;
  /** After a conversion is accepted into the project as `path`. */
  onAccepted?: (path: string, input: SourceInput, result: ConvertResult) => void;
}): void {
  const { host, ws, view, panel, output } = opts;
  const button = h(
    "button",
    { class: "btn btn-small", "data-action": "import-pine" },
    t("convert.button"),
  );
  button.addEventListener("click", async () => {
    const input = await askSource();
    if (!input) return;
    button.disabled = true;
    view.running();
    panel.show(view.id);
    try {
      const service = await opts.service();
      const result = await service.convert(input.language, { source: input.source });
      const name = glotName(
        input.fileName ?? sourceTitle(input.source, input.language) ?? "converted",
        ws.files.keys(),
      );
      if (!(await reviewConversion({ ...input, name, result }))) {
        view.discarded();
        return;
      }
      await ws.create(name, result.glot);
      view.show(name, result);
      opts.onAccepted?.(name, input, result);
      output.log(
        t("convert.logged", {
          language: t(`convert.lang.${input.language}`),
          file: name,
          converted: result.summary.converted,
          notConverted: result.summary.notConverted,
        }),
      );
    } catch (e) {
      view.failed(e);
      output.log(e instanceof Error ? e.message : String(e));
    } finally {
      button.disabled = false;
    }
  });
  host.prepend(button);
}
