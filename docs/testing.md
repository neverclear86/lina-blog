# Tests and checks

| Command | Checks | In CI |
| :-- | :-- | :-- |
| `bunx biome ci` | Formatting, lint and the order of imports | Yes |
| `bun run typecheck` | The types of `.ts` and `.astro` files | Yes |
| `bun run test` | The unit tests | Yes |
| `bun run build`, `bun run build:write` | That the site and the writing page can be built | Yes |
| `bun run lighthouse` | The Lighthouse scores of four pages | Yes |
| `bun run a11y` | Accessibility, in a browser | No |
| `node scripts/audit/reduced-motion.mjs --root . --port 4612` | What still moves under `prefers-reduced-motion: reduce` | No |
| `node scripts/audit/external-links.mjs` | The links that leave the site | No |

Run the first four rows before opening a pull request. They are what `.github/workflows/ci.yml` runs.

## Unit tests

A test is beside the code that it tests, as `<name>.test.ts`. The routes of the Worker are tested with `app.request()` and the Markdown plugins with Sätteri's `markdownToHtml()`. How a page looks is checked by eye, on the dev pages (see [css.md](css.md#samples)).

Some parts have tests of their own kind:

- the stage: [stage.md](stage.md#tests)
- the sync of the writing page: [writing-page.md](writing-page.md#the-random-test-of-the-sync)
- the documents: `src/test/docs.test.ts` fails when `README.md`, `AGENTS.md` or a file of `docs/` names a path such as `src/…` that does not exist, or links to a document or a heading that does not, and `src/test/structure.test.ts` when the tree in [development.md](development.md#project-structure) differs from the directories

### The tests of the CSS

`src/test/css-source.ts` reads the CSS of a `.css` file or of the `<style>` of an `.astro` file as rules with their conditions, so that a test can ask which rules set a property instead of matching the text.

| Test in `src/styles/` | Fails when |
| :-- | :-- |
| `tokens.test.ts` | A pair of colors used for text is under 4.5:1 (WCAG AA), or a line or mark that carries a meaning is under 3:1 |
| `hardcoded-colors.test.ts` | A color is written outside `tokens.css` |
| `token-references.test.ts` | A `var(--name)` without a fallback reads a custom property that nothing defines. A browser does not report that |
| `breakpoints.test.ts` | A `min-width` or `max-width` is not one of the table in [css.md](css.md#breakpoints) |
| `reduced-motion.test.ts` | A `transition` is not turned off under `prefers-reduced-motion: reduce` |
| `page-width.test.ts`, `header-ease-variables.test.ts` | The width of the content, the height of the header or the easing is written again outside `global.css` |
| `style-attributes.test.ts` | An `.astro` file has a `style` attribute or `define:vars` |

## Checks in a browser

They open the build in Playwright's Chromium (`bunx playwright install chromium` if it is not installed yet). Build first, with `LINA_DEV_PAGES=1` to include the sample posts and the dev pages.

**`bun run a11y`** opens every page at 1440px and 390px. It fails on an axe result with `serious` or `critical` impact and on any `color-contrast` result. Axe cannot decide the contrast of some text, for example over a gradient or an image, so `scripts/a11y/run.ts` measures that text on a screenshot with the glyphs hidden. It fails under 4.5:1, or 3:1 for large text. Pass paths or `--widths` to narrow it. The pages are opened without their Content Security Policy, which would block the style that hides the glyphs.

**`node scripts/audit/reduced-motion.mjs --root . --port 4612`** opens every page but the top pages, whose stage still fades between its sections. It counts the animations and transitions that run after the page opens, a Tab, hovers, a scroll and clicks, and fails when any is left. `--motion no-preference` only lists them.

**`node scripts/audit/external-links.mjs`** fails when a link to another host lacks `target="_blank"`, `rel="noopener"` or the note that says it opens in a new tab, and when a link within the site has `target="_blank"` or the note. `--skip <css>` leaves out the links inside the elements that it matches.

## Lighthouse

`bun run lighthouse` measures `/ja/`, `/en/`, `/blog/` and `/blog/dev-preview-sample/` as on a phone, three runs each (`lighthouserc.cjs`). Build with `LINA_DEV_PAGES=1` first.

- A Performance score under the target of its page fails. The target of `/blog/` is 95, and those of the other pages are lower.
- Any other category under 95 only gives a warning.

It starts `astro preview` itself, on port 4321 or on `LHCI_PORT`, and keeps the reports in `.lighthouseci/`. Set `CHROME_PATH` if Chrome is not found. `bun scripts/lighthouse/report.ts` prints the table that CI writes to the job summary.

## Formatting and types

Biome also formats the expressions of an `.astro` file (`{items.map((item) => (…))}`). The elements inside one are indented from the line of its `{`. `bun run check --write` rewrites any other form. Biome leaves Markdown alone (`biome.json`), because its formatter breaks the nested keys of a frontmatter (`sponsor`).

`bun run typecheck` runs `tsc` of TypeScript 7 instead of `astro check`, which needs TypeScript 6. `tsc` reads `.astro` files through `@astrojs/ts-content-mapper` (`contentMappers` in `tsconfig.json`), and it ignores that package without `--runExternalCode`.
