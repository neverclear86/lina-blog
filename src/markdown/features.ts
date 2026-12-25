import type { Features } from "satteri";

/**
 * What Sätteri reads in an article. The site (`astro.config.mjs`) and the check of the import
 * (`scripts/import/rendered.ts`) both use it, so that the check sees what the site renders.
 *
 * Astro takes the frontmatter off before it renders the body. With `frontmatter` on, Sätteri would
 * look for another one, and a body that starts with a rule (`---`) would lose everything up to the
 * next one.
 */
export const MARKDOWN_FEATURES = {
  gfm: true,
  smartPunctuation: true,
  frontmatter: false,
} as const satisfies Features;
