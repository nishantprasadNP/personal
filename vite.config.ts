/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** The answer index and the adapter are server-only. Refuse them in every URL form, including /@fs/. */
const blockPrivateFiles: Plugin = {
  name: "block-private-files",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      let url = req.url ?? "";
      try { url = decodeURIComponent(url); } catch { /* keep the raw form */ }
      if (!/pyq[-_]adapter|UPSC_Bank/i.test(url)) return next();
      res.statusCode = 403;
      res.end("Forbidden");
    });
  },
};

export default defineConfig({
  plugins: [react(), blockPrivateFiles],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    // Vite defaults plus the PYQ adapter, its zip and any local PDF or database.
    fs: { deny: [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**", "**/pyq-adapter/**", "**/UPSC_Bank/**", "*.{zip,pdf,sqlite}"] },
    proxy: { "/api": "http://127.0.0.1:4317" },
  },
  test: {
    include: ["tests/*.test.ts"],
  },
});
