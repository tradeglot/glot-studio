// Shades each bar by the trading session its UTC hour falls in. Sessions overlap
// (London and New York share 13:00 to 16:00 UTC), so the overlap reads darker.
const SESSIONS = [
  { name: "Asia", from: 0, to: 8 },
  { name: "London", from: 7, to: 16 },
  { name: "New York", from: 13, to: 21 },
];

export default {
  activate(ctx) {
    ctx.chart.registerOverlay("sessions", {
      draw({ surface, bars, firstIndex, x, height, theme }) {
        if (!bars.length) return;
        const step = bars.length > 1 ? Math.abs(x(firstIndex + 1) - x(firstIndex)) : 8;
        surface.fillStyle = theme === "light" ? "rgba(0, 0, 0, 0.05)" : "rgba(255, 255, 255, 0.05)";
        bars.forEach((bar, k) => {
          const hour = new Date(bar.time).getUTCHours();
          const left = x(firstIndex + k) - step / 2;
          for (const s of SESSIONS)
            if (hour >= s.from && hour < s.to) surface.fillRect(left, 0, step, height);
        });
      },
    });
  },
};
