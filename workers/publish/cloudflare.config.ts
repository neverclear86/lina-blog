import { bindings, defineConfig } from "cf/config";

// Publish Worker, deployed separately from the site Worker in the root cloudflare.config.ts.
// PUBLISH_TOKEN, GITHUB_TOKEN, NOSTR_CLIENT_KEY and NOSTR_BUNKER_URL are secrets:
// `cf workers secrets update` in production, `.dev.vars` locally. GITHUB_API_URL is only for
// pointing `cf dev` at a local mock.
// NOSTR_INDEX_RELAYS (optional, comma-separated relay URLs, the first 5 are used) can be
// added to `env` with `bindings.text()` to choose where the relay list is read from;
// nostr-relays.ts has defaults.
export default defineConfig({
  worker: {
    name: "lina-blog-publish",
    entrypoint: "src/app.ts",
    compatibilityDate: "2026-09-25",
    env: {
      // Public image bucket, served at https://img.ikili.pro through an R2 custom domain.
      IMAGES: bindings.r2({ name: "lina-blog-images" }),
    },
    observability: { enabled: true },
  },
});
