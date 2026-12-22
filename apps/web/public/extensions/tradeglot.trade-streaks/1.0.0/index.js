// Win and loss streaks from the closed trades of a glot-report 1.0 document.
export default {
  activate(ctx) {
    ctx.report.registerSection("streaks", {
      render(report) {
        const trades = (report && report.trades) || [];
        let win = 0,
          loss = 0,
          bestWin = 0,
          worstLoss = 0,
          wins = 0;
        for (const t of trades) {
          const pnl = Number(t.pnl && t.pnl.amount);
          if (pnl > 0) {
            wins++;
            win++;
            loss = 0;
            bestWin = Math.max(bestWin, win);
          } else if (pnl < 0) {
            loss++;
            win = 0;
            worstLoss = Math.max(worstLoss, loss);
          } else {
            win = 0;
            loss = 0;
          }
        }
        if (!trades.length) return [{ kind: "text", text: "No closed trades in this run." }];
        const share = ((wins / trades.length) * 100).toFixed(1);
        return [
          { kind: "metric", label: "Longest winning streak", value: `${bestWin} trades` },
          { kind: "metric", label: "Longest losing streak", value: `${worstLoss} trades` },
          {
            kind: "metric",
            label: "Winning trades",
            value: `${share}%`,
            hint: `${wins} of ${trades.length}`,
          },
          { kind: "text", text: "Past streaks do not predict future results." },
        ];
      },
    });
  },
};
