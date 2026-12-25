import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import { appShell } from "./build/app-shell.ts";

export default defineConfig({
  plugins: [cloudflare(), appShell()],
  environments: {
    client: {
      build: {
        target: "es2023",
        // The CSP of public/_headers has no `data:`.
        assetsInlineLimit: 0,
        modulePreload: { polyfill: false },
        rolldownOptions: {
          input: { main: "index.html", sw: "src/shell/sw.ts" },
          output: {
            // A service worker is found again by its address, so its name has no hash.
            entryFileNames: (chunk) =>
              chunk.name === "sw" ? "sw.js" : "assets/[name]-[hash].js",
          },
        },
      },
    },
  },
});
