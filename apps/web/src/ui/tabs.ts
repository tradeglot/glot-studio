// Editor tabs: one tab per opened file in this session.
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";

export function mountTabs(host: HTMLElement, ws: Workspace) {
  const opened: string[] = [];
  const render = () => {
    if (ws.active && !opened.includes(ws.active)) opened.push(ws.active);
    for (let i = opened.length - 1; i >= 0; i--) if (!ws.files.has(opened[i]!)) opened.splice(i, 1);
    clear(host);
    for (const path of opened) {
      const active = path === ws.active;
      host.append(
        h(
          "button",
          {
            class: active ? "tab active" : "tab",
            role: "tab",
            "aria-selected": String(active),
            onclick: () => ws.open(path),
          },
          path.split("/").pop() ?? path,
        ),
      );
    }
  };
  ws.onChange(render);
  render();
}
