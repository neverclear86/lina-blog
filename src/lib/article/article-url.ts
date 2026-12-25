/**
 * The public URL of an article, in the canonical form with a slash at the end. The copies on Nostr
 * and Zenn point to it, and it is how a copy is later told to be of this site.
 */
export function articleUrl(slug: string): string {
  return `https://ikili.pro/blog/${slug}/`;
}
