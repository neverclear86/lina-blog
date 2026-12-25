import { type HastNode, markdownToHast } from "satteri";
import { findForbiddenHtml } from "../../src/lib/article/article-syntax.ts";
import { MARKDOWN_FEATURES } from "../../src/markdown/features.ts";

/**
 * Looks at an article as the site renders it, after its images have got their URLs. `checkArticle`
 * reads the Markdown with the parser of the editor, which takes a few malformed texts for something
 * else than Sätteri does, so what reaches the site is looked at once more here.
 *
 * @param body The Markdown after the frontmatter, with the URLs of the images.
 * @param isImageUrl Tells whether a URL is that of an imported image.
 * @returns What the article must not have: tags and image URLs, as they are written.
 */
export function findForbiddenOutput(
  body: string,
  isImageUrl: (url: string) => boolean,
): string[] {
  const found: string[] = [];
  const visit = (node: HastNode) => {
    if (node.type === "raw") {
      const tag = findForbiddenHtml(node.value);
      if (tag !== null) found.push(tag);
    }
    if (node.type === "element" && node.tagName === "img") {
      const src = String(node.properties.src ?? "");
      if (!isImageUrl(src)) found.push(src);
    }
    if ("children" in node) node.children.forEach(visit);
  };
  // Astro renders the trimmed body, in which code that starts the body has lost its indentation.
  visit(markdownToHast(body.trim(), { features: MARKDOWN_FEATURES }));
  return found;
}
