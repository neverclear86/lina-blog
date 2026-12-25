import { defineMdastPlugin } from "satteri";

/** A fence's language followed by `:` and a file name, as in ```` ```ts:src/hello.ts ````. */
const LANG_WITH_FILENAME = /^([^:]*):(.+)$/;

/**
 * Mdast plugin that wraps every code block in `<figure class="code-block">`, with the file name of a
 * fence written as ```` ```ts:src/hello.ts ```` in a `<figcaption>` before the `<pre>`. A block without
 * a file name has no `<figcaption>`.
 *
 * The language of the block that a highlighter sees later is the part before the first `:` (none when
 * that part is empty), so it sees `ts` for the fence above; the meta is kept. A language followed by
 * `:` with nothing after it is not a file name, and stays the language as written.
 */
export const codeFilename = defineMdastPlugin({
  name: "code-filename",
  code(node, ctx) {
    const match = LANG_WITH_FILENAME.exec(node.lang ?? "");
    const block = {
      type: "code" as const,
      lang: match ? match[1] : node.lang,
      meta: node.meta,
      value: node.value,
    };
    ctx.replaceNode(node, {
      type: "codeBlock",
      data: { hName: "figure", hProperties: { className: ["code-block"] } },
      children: match
        ? [
            {
              type: "codeBlockTitle",
              data: { hName: "figcaption" },
              children: [{ type: "text", value: match[2] }],
            },
            block,
          ]
        : [block],
    });
  },
});
