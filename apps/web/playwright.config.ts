import { defineConfig } from "@playwright/test";

// E2E_ENGINE=mock (default, CI) runs against the mock engine; E2E_ENGINE=wasm against the real
// engine built with scripts/build-engine.sh.
const engine = process.env.E2E_ENGINE ?? "mock";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "line",
  use: {
    baseURL: `http://localhost:4173/?engine=${engine}`,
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
    command: "pnpm build && pnpm preview --strictPort",
    // A made-up AI analytics partner, answered at /api/config by vite.config.ts.
    env: { STUDIO_PARTNER: "acme:Acme" },
    port: 4173,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
