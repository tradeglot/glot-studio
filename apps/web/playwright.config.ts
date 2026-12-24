import { createServer, type AddressInfo } from "node:net";

import { defineConfig } from "@playwright/test";

// E2E_ENGINE=mock (default, CI) runs against the mock engine; E2E_ENGINE=wasm against the real
// engine built with scripts/build-engine.sh.
const engine = process.env.E2E_ENGINE ?? "mock";

/** Asks the system for a port nothing is listening on. */
function freePort(): Promise<string> {
  return new Promise((resolve, reject) => {
    const probe = createServer().once("error", reject);
    probe.listen(0, "localhost", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(String(port)));
    });
  });
}

// A new port per run, so a preview server left behind by a cancelled run cannot block the next
// one; `--bypass-lock` below is for the same case, as Vite otherwise refuses a second preview of
// one project on any port. Playwright loads this file again in every worker; the variable gives
// them the same port.
const port = (process.env.E2E_PORT ??= await freePort());

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "line",
  use: {
    baseURL: `http://localhost:${port}/?engine=${engine}`,
    // The specs start in the Developer role; a first visit without a saved role starts in Trader
    // (`roles.spec.ts` covers that).
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://localhost:${port}`,
          localStorage: [{ name: "glot-studio.role", value: "developer" }],
        },
      ],
    },
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  // Frame timing is only meaningful when nothing else renders at the same time: on a machine
  // with many cores Playwright starts one worker per core, and the other specs starve the
  // chart's frames (seen on macOS with 15 workers). The perf spec therefore runs after the
  // rest of the suite has finished, in its own project.
  projects: [
    { name: "e2e", testIgnore: /perf\.spec\.ts/ },
    { name: "perf", testMatch: /perf\.spec\.ts/, dependencies: ["e2e"] },
  ],
  webServer: {
    command: `pnpm build && pnpm preview --strictPort --bypass-lock --port ${port}`,
    // A made-up AI analytics partner, answered at /api/config by vite.config.ts.
    env: { STUDIO_PARTNER: "acme:Acme" },
    port: Number(port),
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
