import { fileURLToPath } from "node:url";
import { defineHastPlugin } from "satteri";
import sharp from "sharp";

/** The URL of an image that `scripts/import/` wrote, on the site or, with `--local`, without it. */
const IMPORTED = /^(?:https:\/\/ikili\.pro)?\/img\/([0-9a-f]{64}\.webp)$/;

/**
 * Hast plugin that lets the photos of an article load as the reader comes near them, and gives them
 * their size, so that the text below a photo does not move when it arrives.
 *
 * It is for the images that `scripts/import/` wrote. Any other image is left unchanged.
 *
 * @param directory Where the imported images are, `public/img/`. An image that is not there fails the
 *   build.
 */
export function articleImages(directory: URL) {
  return defineHastPlugin({
    name: "article-images",
    element: {
      filter: ["img"],
      async visit(node, ctx) {
        const [, name] = IMPORTED.exec(String(node.properties.src)) ?? [];
        if (name === undefined) return;
        const file = fileURLToPath(new URL(name, directory));
        const { width, height } = await sharp(file).metadata();
        ctx.setProperty(node, "width", width);
        ctx.setProperty(node, "height", height);
        ctx.setProperty(node, "loading", "lazy");
      },
    },
  });
}
