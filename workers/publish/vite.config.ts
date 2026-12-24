import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// `cf` builds and serves the publish Worker with Vite. The Worker itself is configured in
// cloudflare.config.ts, which the plugin reads.
export default defineConfig({ plugins: [cloudflare()] });
