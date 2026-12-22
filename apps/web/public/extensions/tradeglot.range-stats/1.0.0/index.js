// Summary statistics of the candles on the chart, shown in a bottom panel.
const fmt = (n, d = 2) =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "–";

export default {
  activate(ctx) {
    ctx.panels.register("stats", {
      async render(root) {
        const bars = await ctx.data.candles();
        root.textContent = "";
        if (!bars.length) {
          root.textContent = "No candles on the chart yet.";
          return;
        }
        const high = Math.max(...bars.map((b) => b.high));
        const low = Math.min(...bars.map((b) => b.low));
        const range = bars.reduce((s, b) => s + (b.high - b.low), 0) / bars.length;
        const first = bars[0].close;
        const last = bars[bars.length - 1].close;
        const change = ((last - first) / first) * 100;
        const rows = [
          ["Candles", bars.length.toLocaleString("en-US")],
          ["Highest high", fmt(high)],
          ["Lowest low", fmt(low)],
          ["Average bar range", fmt(range)],
          ["Change, first to last close", `${change >= 0 ? "+" : ""}${fmt(change)}%`],
        ];
        const table = document.createElement("table");
        table.dataset.stats = "";
        table.style.cssText = "border-collapse:collapse;font-variant-numeric:tabular-nums";
        for (const [label, value] of rows) {
          const tr = table.insertRow();
          const th = document.createElement("th");
          th.textContent = label;
          th.style.cssText =
            "text-align:left;font-weight:400;color:var(--tg-muted);padding:2px 16px 2px 0";
          const td = tr.insertCell();
          td.textContent = value;
          tr.prepend(th);
        }
        root.append(table);
      },
    });
  },
};
