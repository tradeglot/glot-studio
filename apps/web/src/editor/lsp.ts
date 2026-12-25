// Starts the Monaco <-> glot-lsp bridge over the engine connection.
import type { EngineClient } from "@glot-studio/engine-client";
import { LspBridge } from "@glot-studio/glot-language";
import { t } from "../i18n";
import { hoverText } from "../errors/problem-text";
import { monaco } from "./monaco";

export async function startLsp(engine: EngineClient): Promise<LspBridge> {
  const bridge = new LspBridge(
    monaco,
    (message) => engine.lsp(message),
    { cannotRename: t("editor.cannotRename") },
    (m) => ({ ...m, message: hoverText(m) }),
  );
  await bridge.start();
  return bridge;
}
