import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "bebas-ai",
    compatibilityDate: "2026-12-15",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "./src/index.ts",
    domains: ["ai.falahw.my.id"],
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
    exports: {
      default: exports.worker(),
      AiVault: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      AI: bindings.ai({ dev: { remote: true } }),
      ADMIN_SECRET: bindings.secret(),
    },
  },
});
