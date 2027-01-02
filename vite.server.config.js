import { defineConfig } from "vite";
import { rulesHash } from "./server/rules.js";

/** The leaderboard server with the game's rules in one file. */
export default defineConfig({
  publicDir: false,
  define: { __RULES__: JSON.stringify(rulesHash()) },
  build: {
    ssr: "server/server.js",
    outDir: "server-dist",
    target: "node24",
    rollupOptions: { output: { entryFileNames: "server.mjs" } },
  },
});
