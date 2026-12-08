import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // the SDK's ESM build imports BN from CJS @anchor-lang/core; let Vite transform it
    server: { deps: { inline: [/@pm-amm/] } },
  },
});
