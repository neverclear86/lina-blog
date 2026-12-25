import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { devPagesEnabled } from "./dev/dev-pages";
import { blogSchema } from "./lib/blog/blog-schema";

/**
 * Blog posts: Markdown files under `src/content/blog/`. The glob loader uses a post's `slug`
 * frontmatter as its entry id.
 *
 * `astro dev` also loads `src/content/blog-dev/`, posts for checking how pages look, and so does
 * `astro build` when `LINA_DEV_PAGES` is `1` (the same switch as the dev pages, `devPagesEnabled`).
 * They are checked by the same schema. In that build they also reach `/blog/`, the pages of the tags,
 * the series and the topics, the pages of the posts (`/blog/<slug>/`), the latest posts on the home
 * page, `/rss.xml`, the text version and the OGP images of the posts (`/og/blog/<slug>.png`); without
 * the variable `astro build` leaves them out.
 */
const blog = defineCollection({
  loader: glob({
    pattern: devPagesEnabled(import.meta.env.DEV ? "dev" : "build", process.env)
      ? ["blog/**/*.md", "blog-dev/**/*.md"]
      : "blog/**/*.md",
    base: "./src/content",
  }),
  schema: blogSchema,
});

export const collections = { blog };
