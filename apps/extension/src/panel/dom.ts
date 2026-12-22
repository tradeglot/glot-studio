type Attrs = Record<string, string | number | boolean | EventListener | null | undefined>;
type Child = Node | string | null | undefined | false;

/** h("button", { class: "x", onclick }, "text"). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

/** A labelled input; `input` fires with its text on every edit. */
export function field(
  label: string,
  value: string,
  input: (text: string) => void,
  attrs: Attrs = {},
): HTMLLabelElement {
  const el = h("input", { autocomplete: "off", spellcheck: "false", ...attrs });
  el.value = value;
  el.addEventListener("input", () => input(el.value));
  return h("label", { class: "field" }, h("span", {}, label), el);
}
