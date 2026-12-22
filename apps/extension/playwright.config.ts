import { defineConfig } from "@playwright/test";

// Loads the mock build (dist/mock: the mock engine, no closed files) as an unpacked extension.
// All prices are scripted, so no test needs the network. LENS_DIST=dist/lens runs the same tests
// on a build with the real engine.
// The background worker's requests are scripted too, not only the panel's.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "line",
});
