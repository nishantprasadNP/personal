import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";
import { EMPTY_PORT, SCAN_PORTS } from "./tests/e2e/ports.ts";

// The existing browser tests, unchanged, against the Worker instead of the Express server.
// Left out: tests of the laptop's own folder, typed questions and the import panel, which stay on the laptop.
const server = (mode: "empty" | "scan", port: number) => ({
  command: "npx tsx tests/worker/e2e-server.ts",
  env: { E2E_MODE: mode, E2E_PORT: String(port) },
  url: `http://127.0.0.1:${port}/api/today`,
  reuseExistingServer: false,
});

export default defineConfig({
  ...base,
  testMatch: ["navigation.spec.ts", "scan.spec.ts", "cloud.spec.ts"],
  testIgnore: [],
  grepInvert: /missing papers: setup help/,
  outputDir: "test-results-cloud",
  webServer: [server("empty", EMPTY_PORT), server("scan", SCAN_PORTS.desktop), server("scan", SCAN_PORTS.mobile)],
});
