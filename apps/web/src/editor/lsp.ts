// Starts the Monaco <-> glot-lsp bridge over the engine connection.
import type { EngineClient } from "@glot-studio/engine-client";
import { LspBridge } from "@glot-studio/glot-language";
import { t } from "../i18n";
import { monaco } from "./monaco";

export async function startLsp(engine: EngineClient): Promise<LspBridge> {
  const bridge = new LspBridge(monaco, (message) => engine.lsp(message), {
    cannotRename: t("editor.cannotRename"),
  });
  await bridge.start();
  return bridge;
}
