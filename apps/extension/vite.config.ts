import { existsSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const mock = process.env.VITE_ENGINE === "mock";
const out = mock ? "dist/mock" : "dist/lens";

// The engine is closed and never in this repository: a build uses the file that
// scripts/fetch-engine.mjs (or a maintainer's build) put in the Studio's public folder. Chrome
// does not allow an extension to download code, so the file goes inside the package.
function bundleEngine(): Plugin {
  const from = process.env.GLOT_ENGINE_WASM ?? here("../web/public/engine/glot_wasm.wasm");
  return {
    name: "bundle-engine",
    async closeBundle() {
      if (mock) return;
      if (!existsSync(from))
        throw new Error(
          `no engine at ${from}: run node scripts/fetch-engine.mjs, or VITE_ENGINE=mock`,
        );
      await mkdir(here(`${out}/engine`), { recursive: true });
      await copyFile(from, here(`${out}/engine/glot_wasm.wasm`));
      await copyFile(
        here("../../engine/ENGINE-LICENSE.md"),
        here(`${out}/engine/ENGINE-LICENSE.md`),
      );
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [bundleEngine()],
  define: { __LENS_MOCK__: JSON.stringify(mock) },
  worker: { format: "es" },
  build: {
    target: "chrome120",
    outDir: out,
    modulePreload: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: { panel: here("panel.html"), background: here("src/background.ts") },
      output: {
        entryFileNames: (c) =>
          c.name === "background" ? "background.js" : "assets/[name]-[hash].js",
      },
    },
  },
});
