# CSS and components

How the pages other than the top page look, and the rules of their CSS. The top page has a layout and some rules of its own, in [stage.md](stage.md), and the writing page has its own CSS in `workers/write/src/styles.css`.

The design is one of a few parts: a head with contour lines and the orange band of the top page, hairlines between the parts of a page instead of boxes, and text in the fonts of the reader's device. The site is always dark. What is not the post itself has as few words as possible. An icon without a visible text has a name for assistive technology and a `title`.

## Where CSS is written

CSS is plain CSS. A style that belongs to one component is in the scoped `<style>` of that component. What several components share is in a few global files. `src/layouts/Layout.astro` imports those in `src/styles/`, and `src/components/article/ArticleBody.astro` those in `src/markdown/`. The top page loads only `tokens.css` and `sr-only.css`.

| File | Holds |
| :-- | :-- |
| `src/styles/tokens.css` | The colors. Most colors of the pages are other names of the colors of the stage (`--stage-*`). Those of code blocks are `--code-*`. The writing page uses this file too, so its colors change with it |
| `src/styles/global.css` | The frame of the page, the width of its content (`.page-width`: at most 1440px with the padding, centered), the fonts, the variables of `html`, the links, the outline of the keyboard focus and the scroll padding |
| `src/styles/sr-only.css` | `.sr-only`, and `.sr-only-focusable`, which is hidden until it has the focus, for the skip link |
| `src/styles/parts.css` | The shapes that the components and the articles share: the slanted label (`.slant-chip`), the slanted link at the end of a page (`.slant-button`) and the accordion |
| `src/markdown/article.css` | The elements that rendered Markdown makes, under `.article-body` |
| `src/markdown/highlight.css` | The code blocks |

The variables of `html` in `global.css`:

| Variable | Holds |
| :-- | :-- |
| `--font-sans`, `--font-mono` | The fonts (see [Fonts](#fonts)) |
| `--page-gutter` | The padding at the left and right of a page, 16px to 64px with the width of the window |
| `--header-h` | The height of the sticky header |
| `--ease-out` | The easing of the movements |
| `--slant` | The angle of the slanted blocks |
| `--cut`, `--cut-s` | The size of the notched corners |

## Rules

A test fails when one of these is broken, except the last (see [testing.md](testing.md#the-tests-of-the-css)).

- Write color values only in `tokens.css`, and use the tokens (`var(--text)`) elsewhere in CSS and in the markup. Inline SVG takes `currentColor`. `black` in a mask is allowed, because it sets only the opacity.
- Read only custom properties that are defined somewhere.
- Do not write a `style` attribute. The [Content Security Policy](site.md#content-security-policy) blocks it. Pass values with classes.
- Turn every `transition` off under `prefers-reduced-motion: reduce`.
- Change a layout only at the breakpoints below.
- Do not write the values of `.page-width`, `--header-h` and `--ease-out` a second time. Use the class and the variables.
- A component that must style an element outside its own markup wraps only that selector in `:global()`.

Some places cannot read a CSS variable and hold a copy of a color. When a token changes, change them too:

| Copy | Checked by a test |
| :-- | :-- |
| `src/lib/og/og-image.ts`, and `theme-color` in the two layouts | Yes |
| `src/stage/gl/stage.ts` and `src/stage/shots.ts`, for what WebGL draws | No |
| `workers/write/index.html` and `workers/write/public/manifest.webmanifest` | No |

## Breakpoints

| Width | From this width (`min-width: N`) |
| :------- | :------------------------------- |
| `768px`  | The site header has the name logo instead of the face mark, a post row has its date, title and tags on one line, and the text of an article is 17px instead of 16px |
| `1024px` | The band of the page head stands inside the page with its hatched line, and an article has the column of its table of contents |

In `@media`, `sizes` and `matchMedia`, write the wide side of a width N as `min-width: N` and the narrow side as `max-width: N-1`, without decimals such as `767.98px`, so that a window of exactly N px is on the wide side.

The breakpoints of the stage are in `em` and are not in the table. The 404 page moves its number by the size of its own box, with `@container`.

## Header and navigation

The site header (`src/components/site/SiteHeader.astro`) is on every page but the top page, which has a bar of its own (`src/components/home/TopBar.astro`). Both show the same items: `about`, `blog`, `watch`, `mia` and `contact`.

- In the bar, each item leads to a section of the top page.
- In the header, `blog` leads to `/blog/` and is marked as the current item there and on the pages below it. The others lead to their sections of the top page (`navLinks` in `src/components/site/site-nav.ts`).

On a narrow screen the logo is the face mark, so that the five items fit at every width without a menu. On the page of a post the header also has a line that shows how far the reader has read (`src/components/article/article-reading.ts`).

## Fonts

The Astro Fonts API (`fonts` in `astro.config.mjs`) downloads the fonts from Google Fonts at build time, and the pages load them from `/_astro/fonts/`, never from a font CDN. No page but the top page preloads a font.

| Variable | Font | Weights | Used for |
| :-- | :-- | :-- | :-- |
| `--font-sans` | The Japanese font of the reader's device | 400, 700, 900 | Everything by default |
| `--font-heading` | Zen Kaku Gothic New, only the characters of the headings | 900 | The titles, and the headings of an article |
| `--font-mono` | JetBrains Mono, then `--font-sans` for Japanese | 400-800 | The navigation, numbers, dates and code |
| `--font-stage` | Zen Kaku Gothic New, only the characters of the page | 500, 700, 900 | The top page (see [stage.md](stage.md#fonts)) |

- Components use these variables and never name a font. The one exception is the title of `/blog/`, which uses the file of the headings of the stage (`src/components/blog/BlogIndex.astro`).
- Form controls do not inherit `font-family` from `html`, so components set `font: inherit` on them.
- `--font-heading` has only the characters in `HEADING_GLYPHS` of `astro.config.mjs`: the titles, series and headings of the posts (`src/lib/blog/post-texts-source.ts`) and the text of the 404 page. Any other character is drawn with a font of the reader's system, so **a new kind of text in this font has to be added there**. Google ignores the list when it has more than about 1000 characters and sends the font in about 120 chunks. That works as well, but adds their `@font-face` rules to every page.
- The OGP images need a font as one TrueType file, which `src/lib/og/og-font.ts` downloads from the same place. The build fails when it cannot, so **a build needs the network**.

## Samples

`astro dev` serves two dev pages:

- `/dev/components/` (`src/dev/components.astro`) shows the components, with a file for each section in `src/dev/sections/` and the data in `src/dev/samples.ts`. A new component adds a section file and lists it in `components.astro`. The components of the top page have no samples, because they work only on the stage.
- `/dev/markdown/` (`src/dev/markdown.astro`) shows `src/markdown/sample.md` the way articles are rendered. A new Markdown syntax adds its examples there.

`LINA_DEV_PAGES=1 bun run build` puts them into a build, together with the posts in `src/content/blog-dev/`. That build is for screenshots and checks and is never deployed.
