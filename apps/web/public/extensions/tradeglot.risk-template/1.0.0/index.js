// Proposes a commented risk block at the top of the open file.
const BLOCK = [
  "// Risk settings: review before every backtest or paper run.",
  "// - Risk per trade: 1% of equity or less",
  "// - Stop loss on every position",
  "// - Stop for the day after 3 losing trades",
  "",
].join("\n");

export default {
  activate(ctx) {
    ctx.commands.register("insert-risk-block", async () => {
      const file = await ctx.editor.activeText();
      if (!file || !file.text.trim()) return ctx.log("Open a Glot file with code first.");
      if (file.text.includes("// Risk settings:"))
        return ctx.log("This file already has a risk block.");
      const result = await ctx.editor.proposeEdit({
        old: file.text,
        new: BLOCK + file.text,
        reason: "Add a risk settings reminder at the top of the file",
      });
      ctx.log(`Risk block ${result}.`);
    });
  },
};
