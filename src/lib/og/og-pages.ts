import type { Locale } from "../../i18n/locales";
import type { BlogFrontmatter } from "../blog/blog-schema";
import type { OgImageInput } from "./og-image";

/**
 * The pages that have an OGP image: the paths of the images and what each one says.
 *
 * This module only imports the type of `OgImageInput`, never `src/lib/og/og-image.ts` itself, because
 * that module imports sharp, which cannot be loaded in workerd where the pages are prerendered.
 */

/** Site-relative path of the list of the images, which the build reads and then deletes. */
export const OG_IMAGES_LIST_PATH = "/og/images.json";

/** An OGP image to draw: where to write it and what it says. */
export interface OgImagePage {
  /** Site-relative path of the image, such as `/og/blog/some-post-slug.png`. */
  path: string;
  input: OgImageInput;
}

/**
 * Returns the site-relative path of the image of the top page in `lang`: `/stage/ogp-<lang>.jpg`. It is a picture of the
 * stage in `public/stage/`, so it is not in the list of the images to draw.
 */
export function topOgImagePath(lang: Locale): string {
  return `/stage/ogp-${lang}.jpg`;
}

/** Returns the site-relative path of the image of the post `slug`: `/og/blog/<slug>.png`. */
export function postOgImagePath(slug: string): string {
  return `/og/blog/${slug}.png`;
}

/**
 * Returns the images to draw: one for each of `posts`, in its order.
 *
 * An image is in Japanese, the only language of the posts, and says the post's title, its first tag as the category and,
 * when it has one, the name of its sponsor.
 */
export function ogImagePages(
  posts: readonly {
    data: Pick<BlogFrontmatter, "title" | "slug" | "tags" | "sponsor">;
  }[],
): OgImagePage[] {
  return posts.map(({ data }) => ({
    path: postOgImagePath(data.slug),
    input: {
      title: data.title,
      lang: "ja" as const,
      category: data.tags[0],
      sponsor: data.sponsor?.name,
    },
  }));
}
