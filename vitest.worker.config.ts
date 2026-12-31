import { defineConfig } from "vitest/config";

/** Tests that need the local Workers runtime and the built site. */
export default defineConfig({ test: { include: ["tests/worker/*.test.ts"], testTimeout: 20_000 } });
