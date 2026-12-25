import { parseDocument } from "yaml";

/**
 * Reads the YAML of a frontmatter as Astro reads the frontmatter of a post, so that the check of an
 * article accepts only what `astro build` can read, with the same values. The options repeat those
 * of Astro's own reader (`@astrojs/internal-helpers/yaml`); the test compares the two.
 *
 * @param source The text between the `---` lines.
 * @returns The value, or `undefined` for an empty document.
 * @throws {Error} When `source` is not valid YAML.
 */
export function parseFrontmatterYaml(source: string): unknown {
  const document = parseDocument(source, {
    customTags: ["timestamp"],
    merge: true,
    schema: "core",
  });
  if (document.errors.length > 0) {
    throw document.errors[0];
  }
  return document.contents === null ? undefined : document.toJS();
}
