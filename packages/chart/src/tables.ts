// Program tables (`table.new` / `table.cell`, Glot draw.md §11.7) as HTML pinned to the chart
// frame at one of nine positions. A table does not move with bars. Program colors are drawn
// as written; defaults use the `--tg-*` tokens.
import { fontPx } from "./objects";
import { resolveColor } from "./marks";
import type { ChartTheme } from "./theme";
import type { ChartTable } from "./types";

/** CSS placement for a `TablePos` word, inside the price pane (axis and legend stay clear). */
export function placement(position: string): string {
  const [v = "top", hz = "right"] = position.split("_");
  const vert =
    v === "bottom"
      ? "bottom:52px"
      : v === "middle"
        ? "top:50%;transform:translateY(-50%)"
        : "top:28px";
  const horiz =
    hz === "left"
      ? "left:8px"
      : hz === "center"
        ? "left:50%;transform:translateX(-50%)"
        : "right:80px";
  if (v === "middle" && hz === "center") return "top:50%;left:50%;transform:translate(-50%,-50%)";
  return `${vert};${horiz}`;
}

/** Replaces the children of `layer` with one HTML table per program table. */
export function renderTables(layer: HTMLElement, tables: ChartTable[], th: ChartTheme): void {
  layer.replaceChildren();
  for (const t of tables) {
    const el = document.createElement("table");
    el.className = "glot-chart-table";
    el.dataset.position = t.position;
    const bg = resolveColor(t.bgcolor, th);
    const border = resolveColor(t.borderColor, th) ?? th.grid;
    const frame = resolveColor(t.frameColor, th) ?? border;
    el.style.cssText =
      `position:absolute;${placement(t.position)};border-collapse:collapse;` +
      `background:${bg ?? "transparent"};font-family:${th.font};pointer-events:auto;` +
      (t.frameWidth > 0 ? `outline:${t.frameWidth}px solid ${frame};` : "");
    const cells = new Map(t.cells.map((c) => [`${c.column},${c.row}`, c]));
    // Cells covered by a merged cell (`table.merge_cells`) are not drawn.
    const covered = new Set<string>();
    for (const c of t.cells)
      for (let dc = 0; dc < (c.colspan ?? 1); dc++)
        for (let dr = 0; dr < (c.rowspan ?? 1); dr++)
          if (dc || dr) covered.add(`${c.column + dc},${c.row + dr}`);
    for (let r = 0; r < t.rows; r++) {
      const tr = document.createElement("tr");
      let used = false;
      for (let c = 0; c < t.columns; c++) {
        if (covered.has(`${c},${r}`)) continue;
        const cell = cells.get(`${c},${r}`);
        const td = document.createElement("td");
        if (cell && (cell.colspan ?? 1) > 1) td.colSpan = cell.colspan!;
        if (cell && (cell.rowspan ?? 1) > 1) td.rowSpan = cell.rowspan!;
        if (cell) {
          used = true;
          td.textContent = cell.text;
          const cbg = resolveColor(cell.bgcolor, th);
          td.style.cssText =
            `padding:2px 6px;white-space:pre;text-align:${cell.halign || "center"};` +
            `font-size:${fontPx(cell.size)}px;color:${resolveColor(cell.textColor, th) ?? th.text};` +
            (cbg ? `background:${cbg};` : "");
        }
        if (t.borderWidth > 0) td.style.border = `${t.borderWidth}px solid ${border}`;
        tr.append(td);
      }
      if (used) el.append(tr);
    }
    if (el.rows.length) layer.append(el);
  }
}
