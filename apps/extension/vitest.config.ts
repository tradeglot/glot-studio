import { defineConfig } from "vitest/config";

export default defineConfig({
  define: { __LENS_MOCK__: "false" },
  test: { include: ["test/**/*.test.ts"] },
});
