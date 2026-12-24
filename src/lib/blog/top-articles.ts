/**
 * Makes the list of articles of the top page: the newest posts of the blog and, while there are few
 * of them, the articles on Zenn from before the blog.
 */
import type { BlogFrontmatter } from "./blog-schema";
import { newestPosts } from "./latest-posts";
import { ZENN_ARTICLES, type ZennArticle } from "./zenn-articles";

/** How many articles the top page lists. */
export const TOP_ARTICLES_SHOWN = 5;

/** An article in the list of the top page. */
export interface TopArticle {
  title: string;
  /** Path of the post on this site, or URL of the article on Zenn. */
  href: string;
  date: Date;
  /** The tags of a post of this blog. An article on Zenn has none. */
  tags: BlogFrontmatter["tags"];
  /** Whether the article is on Zenn and not on this site. */
  zenn: boolean;
  /** Whether a sponsor paid for the post. */
  sponsored: boolean;
  /** What the post is about. An article on Zenn has none. */
  description?: string;
}

/** A post of the `blog` collection, as far as the list needs it. */
interface Post {
  data: Pick<
    BlogFrontmatter,
    "title" | "slug" | "date" | "tags" | "description" | "sponsor"
  >;
}

/**
 * Returns up to `limit` articles, newest first: the newest of `posts`, then articles of `zenn` in
 * the places that are left. The posts of this blog always come before the articles on Zenn,
 * whatever their dates.
 *
 * @param posts Posts of the `blog` collection, in any order.
 * @param zenn Articles on Zenn, newest first.
 */
export function topArticles(
  posts: readonly Post[],
  limit: number = TOP_ARTICLES_SHOWN,
  zenn: readonly ZennArticle[] = ZENN_ARTICLES,
): TopArticle[] {
  const own = newestPosts(posts, limit).map(({ data }) => ({
    title: data.title,
    href: `/blog/${data.slug}/`,
    date: data.date,
    tags: data.tags,
    zenn: false,
    sponsored: data.sponsor !== undefined,
    description: data.description,
  }));
  const older = zenn.slice(0, limit - own.length).map((article) => ({
    title: article.title,
    href: article.url,
    date: article.date,
    tags: [],
    zenn: true,
    sponsored: false,
  }));
  return [...own, ...older];
}
