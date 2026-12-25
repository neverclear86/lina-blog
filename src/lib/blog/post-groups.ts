/**
 * The groups that the author of a post names freely: its series (`series`), whose parts are read one
 * after another, and its topics (`topics`), which the pages show as `#Minecraft`. The page of a
 * series is `/blog/series/<slug>/` and that of a topic `/blog/topics/<slug>/`; both exist as soon as a
 * post names them.
 */
import type { BlogFrontmatter } from "./blog-schema";
import { postsNewestFirst } from "./latest-posts";
import { nameSlug } from "./name-slug";

/** A series or a topic, as a page links to it. */
export interface PostGroup {
  /** The name, as the newest post of the group writes it. */
  name: string;
  /** Path of its page, encoded for a URL. */
  path: string;
}

/** The series of a post, and the place of the post in it. */
export interface SeriesPart extends PostGroup {
  /** Number of the post in the series, from 1, in the order of the dates. */
  number: number;
  /** How many posts the series has. */
  count: number;
}

/** A post as this file needs it. */
interface Post {
  data: Pick<BlogFrontmatter, "slug" | "date" | "series" | "topics">;
}

type GroupKind = "series" | "topics";

/** The names of the groups of `kind` that a post is in. */
function namesOf({ data }: Post, kind: GroupKind): readonly string[] {
  if (kind === "topics") return data.topics ?? [];
  return data.series === undefined ? [] : [data.series];
}

function groupPath(kind: GroupKind, slug: string): string {
  return `/blog/${kind}/${encodeURIComponent(slug)}/`;
}

/** The posts of each group of `kind`, newest first, by the slug of its name. */
function groupPosts<T extends Post>(
  posts: readonly T[],
  kind: GroupKind,
): Map<string, { group: PostGroup; posts: T[] }> {
  const groups = new Map<string, { group: PostGroup; posts: T[] }>();
  for (const post of postsNewestFirst(posts)) {
    const named = new Map(
      namesOf(post, kind).map((name) => [nameSlug(name), name]),
    );
    for (const [slug, name] of named) {
      const found = groups.get(slug);
      if (found) found.posts.push(post);
      else
        groups.set(slug, {
          group: { name, path: groupPath(kind, slug) },
          posts: [post],
        });
    }
  }
  return groups;
}

/** Returns the topics of a post, without those that it names twice. */
export function topicsOf(data: Pick<BlogFrontmatter, "topics">): PostGroup[] {
  const named = new Map(
    (data.topics ?? []).map((name) => [nameSlug(name), name]),
  );
  return [...named].map(([slug, name]) => ({
    name,
    path: groupPath("topics", slug),
  }));
}

/** Returns the `getStaticPaths` entries of the pages of topics, with the posts newest first. */
export function topicPagePaths<T extends Post>(posts: readonly T[]) {
  return [...groupPosts(posts, "topics")].map(([topic, { group, posts }]) => ({
    params: { topic },
    props: { topic: group, posts },
  }));
}

/** Returns the `getStaticPaths` entries of the pages of series, with the posts from the first part on. */
export function seriesPagePaths<T extends Post>(posts: readonly T[]) {
  return [...groupPosts(posts, "series")].map(([series, { group, posts }]) => ({
    params: { series },
    props: { series: group, parts: posts.reverse() },
  }));
}

/**
 * Returns the posts of the series of the post with `slug`, from the first part on, or nothing when the
 * post is in no series.
 */
export function seriesPartsOf<T extends Post>(
  posts: readonly T[],
  slug: string,
): T[] {
  for (const { posts: parts } of groupPosts(posts, "series").values()) {
    if (parts.some(({ data }) => data.slug === slug)) return parts.reverse();
  }
  return [];
}

/** A post in a list of posts. */
export interface ListedPost<T> {
  post: T;
  /** Its place in its series, or `undefined` when it is in none. */
  series: SeriesPart | undefined;
  /**
   * Whether a newer part of its series is in the list. A series takes one row of a list, that of its
   * newest part, so that a long one does not fill it; a folded post only shows in a search.
   */
  folded: boolean;
}

/**
 * Returns `posts` for a list, in their order, which is newest first.
 *
 * @param all Every post of the blog, to count the parts of a series that the list leaves out.
 */
export function listPosts<T extends Post>(
  posts: readonly T[],
  all: readonly Post[],
): ListedPost<T>[] {
  const places = new Map<string, SeriesPart>();
  for (const { group, posts: parts } of groupPosts(all, "series").values()) {
    parts.forEach(({ data }, index) => {
      const count = parts.length;
      places.set(data.slug, { ...group, number: count - index, count });
    });
  }
  const shown = new Set<string>();
  return posts.map((post) => {
    const series = places.get(post.data.slug);
    const folded = series !== undefined && shown.has(series.path);
    if (series) shown.add(series.path);
    return { post, series, folded };
  });
}
