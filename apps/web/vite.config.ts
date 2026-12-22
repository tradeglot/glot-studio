import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Connect, type Plugin } from "vite";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Cross-origin isolation: the WASM engine may use threads and
// SharedArrayBuffer later; "credentialless" keeps same-origin assets working without CORP headers.
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
};

// `monaco-esm/...` points at monaco-editor's ESM tree, so the Studio can import the editor
// without its bundled languages (src/editor/generated/monaco-features.ts).
const monacoEsm = realpathSync(
  fileURLToPath(new URL("./node_modules/monaco-editor/esm/vs", import.meta.url)),
);

// `/api/config` for local runs: the hosted Worker answers it from its settings
// (deploy/preview/config.mjs). Here STUDIO_PARTNER="id:Name" sets a partner (the end-to-end tests
// use a made-up one); without it the Studio runs with no partner.
function localConfig(): Plugin {
  const [id, ...rest] = (process.env.STUDIO_PARTNER ?? "").split(":");
  const body = JSON.stringify({ partner: id && rest.length ? { id, name: rest.join(":") } : null });
  const answer: Connect.NextHandleFunction = (_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(body);
  };
  return {
    name: "local-config",
    configureServer: (server) => void server.middlewares.use("/api/config", answer),
    configurePreviewServer: (server) => void server.middlewares.use("/api/config", answer),
  };
}

export default defineConfig({
  plugins: [localConfig()],
  resolve: { alias: { "monaco-esm": monacoEsm } },
  server: { headers: isolation, port: 5173 },
  preview: { headers: isolation, port: 4173 },
  define: { __STUDIO_VERSION__: JSON.stringify(pkg.version) },
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 4096 },
});
