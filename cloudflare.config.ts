import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "lina-blog",
    compatibilityDate: "2026-09-25",
    assets: {
      // `/` and `/api/*` run the Worker first. `/` has no static page, and the Hono route in
      // `src/lib/server/api.ts` answers curl and other command-line clients with the text art and the
      // text version fetched through the ASSETS binding, and redirects browsers to `/ja/` or `/en/`
      // by `Accept-Language`. `/api/*` has no static files and is served by the routes in
      // `src/lib/server/api.ts`; without it here, `notFoundHandling` would answer those paths from
      // assets. Other static pages are served from assets without starting the Worker.
      runWorkerFirst: ["/", "/api/*"],
      // A GET for a path with no file gets `/404.html` (`src/pages/404.astro`) with status 404,
      // without starting the Worker. A page that exports `prerender = false` has no file either,
      // so it must be added to `runWorkerFirst` above.
      notFoundHandling: "404-page",
    },
    env: {
      // The Worker reads the built files through this binding. The Cloudflare adapter adds the
      // same name when it is missing; it is written here to keep it next to its use.
      ASSETS: bindings.assets(),
      // Binding for the contact form notification mail built by src/lib/contact/contact-mail.ts. The
      // recipient is not written here but kept in the CONTACT_MAIL_TO secret (.dev.vars locally), and
      // a binding without a destination restriction can only send to verified destination addresses.
      CONTACT_MAIL: bindings.sendEmail({
        allowedSenderAddresses: ["noreply@ikili.pro"],
      }),
    },
    observability: { enabled: true },
  },
});
