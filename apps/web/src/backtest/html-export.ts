// One self-contained HTML file of the backtest panel: the report, its risk footer and any
// analysis shown. Buttons are dropped; the color tokens and the rules that style the copied
// elements are inlined, so the file opens offline in both themes.

function usedRules(sheets: Iterable<CSSStyleSheet>, root: Element): string[] {
  const out: string[] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        if (rule.selectorText.includes(":root") || matches(root, rule.selectorText))
          out.push(rule.cssText);
      } else if (rule instanceof CSSMediaRule && rule.cssText.includes("--tg-")) {
        out.push(rule.cssText);
      }
    }
  };
  for (const s of sheets) {
    try {
      visit(s.cssRules);
    } catch {
      // A cross-origin sheet (fonts) cannot be read; the export falls back to system fonts.
    }
  }
  return out;
}

function matches(root: Element, selector: string): boolean {
  try {
    return root.matches(selector) || root.querySelector(selector) !== null;
  } catch {
    return false;
  }
}

function escape(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
}

/** The panel content as a standalone HTML document. */
export function reportHtml(panel: Element, title: string, lang = "en"): string {
  const copy = panel.cloneNode(true) as Element;
  copy.querySelectorAll("button, select, .analysis-actions").forEach((e) => e.remove());
  const css = usedRules(document.styleSheets, copy).join("\n");
  return [
    "<!doctype html>",
    `<html lang="${escape(lang)}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escape(title)}</title>`,
    `<style>\n${css}\nbody { margin: 0 auto; max-width: 960px; padding: 16px;` +
      " background: var(--tg-bg); color: var(--tg-text); font-family: var(--tg-font-ui), system-ui, sans-serif; }\n</style>",
    "</head>",
    `<body>\n${copy.outerHTML}\n</body>`,
    "</html>",
  ].join("\n");
}

export function downloadText(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
