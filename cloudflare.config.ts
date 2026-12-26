import { bindings, defineConfig } from "cf/config";

export default defineConfig(({ mode }) => ({
  worker: {
    name: "lina-blog",
    compatibilityDate: "2026-09-25",
    // With a domain, the Worker is not on workers.dev, so the site has one address.
    domains: ["ikili.pro"],
    // A build serves files, so its Worker has only the routes of `src/lib/server/api.ts`. `astro dev`
    // makes the pages in the Worker, with the entry of the Cloudflare adapter and `src/fetch.ts`.
    ...(mode !== "development" && { entrypoint: "./src/worker.ts" }),
    assets: {
      // `/`, `/still` and `/api/*` run the Worker first. `/` and `/still` have no static page, and the
      // Hono route in `src/lib/server/api.ts` answers curl and other command-line clients with a show
      // or a card for the terminal, fetched through the ASSETS binding, and redirects browsers to
      // `/ja/` or `/en/` by `Accept-Language`. `/api/*` has no static files and is served by the routes in
      // `src/lib/server/api.ts`; without it here, `notFoundHandling` would answer those paths from
      // assets. Other static pages are served from assets without starting the Worker.
      runWorkerFirst: ["/", "/still", "/api/*"],
      // A GET for a path with no file gets `/404.html` (`src/pages/404.astro`) with status 404,
      // without starting the Worker.
      notFoundHandling: "404-page",
    },
    env: {
      // The Worker reads the built files through this binding. The Cloudflare adapter adds the
      // same name when it is missing; it is written here to keep it next to its use.
      ASSETS: bindings.assets(),
    },
    observability: { enabled: true },
  },
}));
