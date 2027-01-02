import { defineConfig } from "vite";
import { rulesHash } from "./server/rules.js";

// Start the leaderboard with `npm run scores`.
const proxy = { "/api": "http://127.0.0.1:3121" };

export default defineConfig({
  define: { __RULES__: JSON.stringify(rulesHash()) },
  server: { host: "127.0.0.1", port: 5173, proxy },
  preview: { host: "127.0.0.1", port: 4173, proxy },
});
