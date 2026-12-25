import { defineConfig } from "cf/config";

// The writing page, https://write.ikili.pro. It has no code on the server: the page talks to
// GitHub from the browser. It is on an origin of its own, so that nothing on the site can read the
// GitHub token that the page keeps.
export default defineConfig({
  worker: {
    name: "lina-blog-write",
    compatibilityDate: "2026-09-25",
    domains: ["write.ikili.pro"],
    workersDev: false,
    previewUrls: false,
  },
});
