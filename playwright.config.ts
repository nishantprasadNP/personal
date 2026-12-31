import { defineConfig, devices } from "@playwright/test";
import { EMPTY_PORT, FIXTURE_PORTS, SCAN_PORTS, SETUP_PORTS } from "./tests/e2e/ports.ts";

const server = (mode: "empty" | "fixture" | "scan" | "setup", port: number) => ({
  command: `npx tsx tests/e2e/server.ts`,
  env: { E2E_MODE: mode, E2E_PORT: String(port) },
  url: `http://127.0.0.1:${port}/api/today`,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: "tests/e2e",
  testIgnore: "cloud.spec.ts", // needs playwright.cloud.config.ts
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${EMPTY_PORT}` },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [server("empty", EMPTY_PORT), server("fixture", FIXTURE_PORTS.desktop), server("fixture", FIXTURE_PORTS.mobile), server("scan", SCAN_PORTS.desktop), server("scan", SCAN_PORTS.mobile), server("setup", SETUP_PORTS.desktop), server("setup", SETUP_PORTS.mobile)],
});
