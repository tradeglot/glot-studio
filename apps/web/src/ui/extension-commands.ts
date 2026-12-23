// Commands from extensions outside the Extensions tab: in the editor's command palette (F1) and
// on their keybinding (Extension API §1). The Studio's own shortcuts win, because this listens
// last and skips keys something else has handled.
import type { ExtensionHost, Registered } from "../extensions/host";
import type { CodeEditor } from "../editor/editor";

const isMac = () => /mac|iphone|ipad/i.test(navigator.platform);

/** Whether a key press is `binding`, such as "ctrl+alt+r". `ctrl` is Command on a Mac. */
export function matchesKeybinding(
  e: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "code"> & {
    getModifierState?: KeyboardEvent["getModifierState"];
  },
  binding: string,
  mac: boolean,
): boolean {
  const parts = binding.split("+");
  const key = parts.pop()!;
  // The physical key, because Alt and Shift change the character it types.
  if (e.code !== (/\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`)) return false;
  if (e.getModifierState?.("AltGraph")) return false; // AltGr types characters
  const has = (m: string) => parts.includes(m);
  const ctrl = has("ctrl");
  const meta = has("cmd") || (mac && ctrl);
  return (
    e.ctrlKey === (ctrl && !mac) &&
    e.metaKey === meta &&
    e.altKey === has("alt") &&
    e.shiftKey === has("shift")
  );
}

const keyOf = (host: ExtensionHost, c: Registered) =>
  host.manifest(c.ext)?.contributes.commands?.find((x) => x.id === c.id)?.keybinding;

export function wireCommands(
  host: ExtensionHost,
  editor: CodeEditor,
  log: (m: string) => void,
): void {
  const run = (c: Registered) =>
    void host
      .invoke(c.ext, "command", c.id, null)
      .catch((e: Error) => log(`[${c.ext}] ${c.title}: ${e.message}`));
  let actions: { dispose(): void }[] = [];
  host.onChange(() => {
    for (const a of actions) a.dispose();
    actions = host.contributions("command").map((c) =>
      editor.editor.addAction({
        id: `ext.${c.ext}.${c.id}`,
        label: `${host.manifest(c.ext)?.extension.name ?? c.ext}: ${c.title}`,
        run: () => run(c),
      }),
    );
  });
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.repeat || document.querySelector("dialog[open]")) return;
    const hit = host.contributions("command").find((c) => {
      const key = keyOf(host, c);
      return key && matchesKeybinding(e, key, isMac());
    });
    if (!hit) return;
    e.preventDefault();
    run(hit);
  });
}
