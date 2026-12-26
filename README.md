# lina-blog

The repository of [ikili.pro](https://ikili.pro), the personal site and blog of Tsukusu Lina, a self-proclaimed virtual ikiri programmer.
Astro 7 prerenders every page, and Cloudflare Workers serves them from Workers Static Assets, with a small Hono app (`src/worker.ts`) for the routes that run on the Worker, such as the newest videos and the answer to curl.
Articles are written in a private repository, whose workflow builds and deploys the site with them and sends them to Nostr and Zenn (`docs/articles.md`).
The page to write them with, https://write.ikili.pro, is a Worker of its own in `workers/write/` (see “The writing page”).

## 🚀 Project Structure

```text
/
├── docs/               # Documents: how to write an article body, and how an article is written, published and taken down
├── public/             # Static files copied as they are, with `_headers`: the security headers of the static files (the Worker sends the same values) and the caching of the stage's `.bin` files
│   ├── favicon/        # Favicons from the brand kit, unchanged: the mark /li on ink as SVG, and PNGs of 32, 180 and 192 pixels
│   └── stage/          # What the stage of the top page fetches (see “The stage”): directly in it are `type.bin`, the lettering on its walls, the OGP images of the top page and the license of its fonts
│       ├── films/      # Films of the movements: from one section to the next, and one lap around the person in each section
│       └── rigs/       # Layered pictures of the person in each section, which move while the section is open
├── scripts/            # Scripts that run outside the site build
│   ├── a11y/           # `bun run a11y`: axe and a screenshot contrast check
│   ├── audit/          # Audit scripts run by hand: what still moves under `prefers-reduced-motion: reduce`, and the links that leave the site
│   ├── articles-repo/  # Prepares the private repository of the articles (`setup.sh`), with the workflow and the README it puts there
│   ├── avatars/        # Makes the picture of Lina in `src/assets/` from the v2.1 originals (`bun run import:avatars`)
│   ├── deliver/        # Makes Nostr and zenn-contents hold the public articles (`bun run deliver`): it reads what they hold and sends only what differs
│   ├── import/         # Brings the published articles and their images into the site before the build (`bun run import:articles`)
│   └── lighthouse/     # Job summary table of the Lighthouse CI scores
├── src/                # The site; directly in this directory are only `worker.ts`, the Worker of a build, `fetch.ts`, which makes the pages in `astro dev` and while the site is built, and `content.config.ts`, which Astro reads from a fixed place like `fetch.ts`
│   ├── assets/         # Images processed by astro:assets: the ground of contour lines of the page head (`topo.svg`) and a picture of Lina for the sample article, made by `scripts/avatars/` (see “Images and caching”)
│   │   ├── curl-show/  # The outlines of the letters S S R for the answer to curl (see “The answer to curl”)
│   │   ├── icon/       # Face mark SVGs of the brand kit, used as they are by the site header and the top page
│   │   └── name-logo/  # Name logo of the brand kit, kept as it is, for `og-image.ts`, the site header and the bar of the top page, its version in two lines for the answer to curl, the same logo with a blinking cursor, and the names of Lina and Mia (`name-lina.svg`, `name-mia.svg`) in the lettering of the stage
│   ├── components/     # Astro components, in a directory for each part of the site; the `.ts` modules of a part and their tests are in the same directory (the tests that read several parts are directly in `components/`)
│   │   ├── article/    # A post's page: head, body, table of contents, the parts of its series, its topics, reading progress, the copy and share buttons, the links to the next posts and the PR notice
│   │   ├── blog/       # The blog pages (the list with the tag filter and the search), the rows of posts and the date of a post
│   │   ├── home/       # The top page: its bar, its six sections and what stands around them (the canvas, the controls and Mia's window)
│   │   ├── icons/      # The logos of the profiles and the feed, as inline SVG in the current color
│   │   └── site/       # What more than one kind of page uses: header, footer, skip link, page head and the note on a link that leaves the site
│   ├── content/        # The `blog` collection
│   │   ├── blog/       # The published articles, written by `scripts/import/` and ignored by Git
│   │   └── blog-dev/   # Posts for checking how pages look; loaded by astro dev (or with LINA_DEV_PAGES=1)
│   ├── dev/            # The dev pages, added in astro dev (or with LINA_DEV_PAGES=1): /dev/components/, samples of the components, and /dev/markdown/, a sample article with every supported Markdown syntax
│   │   └── sections/   # A section of /dev/components/ in each file, with the classes only that section uses
│   ├── i18n/           # Locales (ja, en), the locale picked for /, the path of the same page in another locale, canonical and hreflang URLs, and the UI strings per locale
│   ├── layouts/        # The layout of every page but the top page (the skip link, the site header and the site footer), the layout of the top page, and the meta tags of `<head>` that both use
│   ├── lib/            # The site's modules that are not components or pages, each with its unit test `<name>.test.ts` beside it: dates, links, page meta, the characters of a font subset, the email address and the profile links, the sitemap, llms.txt and the text version of the site
│   │   ├── article/    # An article as text, before it becomes a post: its YAML, and its form on Nostr and on Zenn
│   │   ├── blog/       # The blog: the frontmatter schema, the pages, RSS, the latest posts, the articles of the top page and the address of a post on Nostr
│   │   ├── curl-show/  # The answer to curl: the drawing of the show and of its card, the draw, the file format and the stream that sends it on time
│   │   ├── github/     # Reading files of a repository and writing them in one commit, through the Git database API
│   │   ├── nostr/      # Talking to Nostr relays and to the remote signer (NIP-46)
│   │   ├── og/         # OGP images: the fonts, the drawing and the pages that have one
│   │   ├── server/     # The routes of the Hono app on the Worker and the check for command-line clients
│   │   └── youtube/    # The YouTube feed and the videos of the top page
│   ├── markdown/       # Markdown rendering with Sätteri: its plugins, the highlighting of code blocks, the CSS of an article and of its code blocks, and the sample article shown at /dev/markdown/
│   ├── pages/          # A file for each URL, all of them prerendered; a directory is a part of the path
│   │   ├── [lang]/     # The pages that exist in every language, generated once for each locale in `src/i18n/locales.ts` (/ja/, /en/)
│   │   ├── ansi/       # /ansi/show/ and /ansi/card/: the files of the answer to curl
│   │   ├── blog/       # /blog/, the posts at /blog/<slug>/ and the pages of the tags, the series and the topics
│   │   ├── og/         # /og/images.json: the OGP images to draw, read and deleted by `astro.config.mjs` after the build
│   │   └── text/       # /text/ja.txt and /text/en.txt: the text version of the site
│   ├── stage/          # The stage of the top page (see “The stage”): its script and CSS, the pose and the framing of each section, and what Lina and Mia say
│   │   ├── css/        # The CSS of the stage, in the parts that `stage.css` puts together in order
│   │   ├── fonts/      # The font of the large headings of the stage, with its license
│   │   ├── gl/         # The drawing with WebGL2: the set, the films, the layered pictures, the shadow and the lettering
│   │   ├── stills/     # Still pictures of the sections, for a browser that cannot run the stage, and the faces beside the lines
│   │   └── ui/         # What the reader operates: the sections, the person, Mia's window, the prompt after the logo and the list of videos
│   ├── styles/         # The global CSS (see “CSS”)
│   ├── test/           # Helpers for the tests, and the test that checks this tree
│   └── types/          # Type declarations of modules that no package declares: `cloudflare:workers` and the virtual modules of `astro.config.mjs`
└── workers/
    └── write/          # The writing page, https://write.ikili.pro (see “The writing page”), with its own `package.json`, Worker config and Vite config
        ├── build/      # The Vite plugin that gives a build its version and tells the service worker which files to keep
        ├── public/     # Its security headers, icons and web app manifest, copied as they are
        └── src/        # The page; directly in it are its CSS, the token of the device, the messages, and `desk.ts`, which connects `ui/` to `sync/`
            ├── editor/ # The CodeMirror editor that shows Markdown in its form, its buttons and its photos
            ├── photo/  # Shrinks a photo and drops its EXIF before it is added; an animated one stays as it is
            ├── shell/  # The service worker, the version of the page, and the photos that Android shares with it
            ├── sync/   # The articles on the device, their sync with GitHub, and the publish buttons. It knows nothing of the DOM
            └── ui/     # The list, the article, its settings and the dialogs
```

The tree names directories only, so that it does not repeat the comment at the top of each file. `src/test/readme-tree.test.ts` fails when the tree names a directory that does not exist or leaves out one that holds files; `src/content/blog/`, which Git ignores, is listed all the same, and below `src/pages/<name>/` a directory is a part of a URL and is not listed.

Every page is prerendered. The Worker runs first only for `/`, `/still` and `/api/*` (`assets.runWorkerFirst` in `cloudflare.config.ts`); other paths are served from Workers Static Assets, and a `GET` for a path with no file gets `/404.html` (`src/pages/404.astro`) with status 404 without starting the Worker (`assets.notFoundHandling`). The Worker of a build (`src/worker.ts`) has only the routes of `src/lib/server/api.ts`. Astro is left out of it, because it would make the Worker three times as large and nine times as slow to load for pages that are files already, so a page that exports `prerender = false` could not be answered, and `prerenderPages()` in `astro.config.mjs` fails the build when there is one. `/` has no page: the route in `src/lib/server/api.ts` answers command-line clients such as curl (`src/lib/server/user-agent.ts`) with `text/plain` (see “The answer to curl”), and redirects other clients to `/en/` when `Accept-Language` prefers English over Japanese and to `/ja/` otherwise. `/still` is answered by the same route. All these responses carry `Vary: User-Agent, Accept-Language`. Every response of `/`, `/still` and `/api/*` also carries the security headers of Hono's `secureHeaders()`, added by middleware in `src/lib/server/api.ts`, because a `_headers` file applies to static assets only and not to responses from the Worker. `Content-Security-Policy` (`frame-ancestors 'none'` only), `X-Frame-Options`, `Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy` and `Strict-Transport-Security` take the values of the `/*` rule in `public/_headers`, and `src/lib/server/api.test.ts` checks that both agree; the other headers, such as `Cross-Origin-Opener-Policy`, keep Hono's defaults. Do not add `src/pages/index.astro`: the routes answer `/`. A request to the Worker that no route matches, such as `/api/nope` or a `POST` to `/`, gets the same 404 page, which `src/worker.ts` reads through the `ASSETS` binding. `astro dev` and the prerendering of a build run `src/fetch.ts` instead, which has the same routes in front of Astro's handlers. Astro calls that app with the request only, so `src/fetch.ts` passes the Worker's bindings and secrets (`env` from `cloudflare:workers`) to it.

Pages that exist in every language go in `src/pages/[lang]/` and are generated once for each locale in `src/i18n/locales.ts` (`/ja/`, `/en/`); their UI strings come from `src/i18n/ui.ts`. Pages outside `[lang]/`, such as the Japanese-only blog under `/blog/`, have no language prefix. Astro's `i18n()` handler in `src/fetch.ts` is never reached, so `astro build` warns that the project does not call it; running it would answer 404 for those unprefixed paths. The bar of the top page links to the same page in the other locale (`languageLinks` in `src/components/site/site-nav.ts`); the pages without a language prefix have no such link. Every page also has a canonical link and hreflang alternates, as absolute URLs under `site` in `astro.config.mjs` (`absoluteUrl` and `alternateLinks` in `src/i18n/paths.ts`): a page under `[lang]/` lists itself in each locale and `x-default` pointing to `/`, and a page without a language prefix lists only itself, in Japanese.

Blog posts are Markdown files in `src/content/blog/`, which `bun run import:articles --from <clone of the articles repository>` writes and Git ignores. Posts for checking how pages look go in `src/content/blog-dev/`: `astro dev` loads them into the same `blog` collection and checks them with the same schema. `astro build` leaves them out unless `LINA_DEV_PAGES=1` is set (see “CSS”); with it they reach the build output like other posts, in `/blog/`, the pages of the tags, the series and the topics, their own pages `/blog/<slug>/`, the latest posts on the home page, `/rss.xml`, the text version and the OGP images `/og/blog/<slug>.png`, so that build is only for screenshots and is never deployed.

The author of a post can put it in a series (`series`) and give it topics (`topics`), which the pages show as `#Minecraft`; [docs/articles.md](docs/articles.md) says how they are written. `src/lib/blog/post-groups.ts` makes the pages `/blog/series/<slug>/` and `/blog/topics/<slug>/` from the posts, with the slug of `src/lib/blog/name-slug.ts`, and numbers the parts of a series by their dates. A list of posts shows only the newest part of each series; the rows of the others are in the HTML with `hidden`, because the search (`src/components/blog/PostSearch.astro`) works on the rows of the page and asks no server.

The page of a post has the link `nostr ↗` in the row of the date and the reading time, to its article on njump, `https://njump.me/<naddr>` (`nostrArticleUrl` in `src/lib/blog/nostr-address.ts`, with the npub of `src/lib/profile-links.ts`), which opens in a new tab. Every post has it, because every published article is sent to Nostr too, after the deploy.

Markdown is rendered by Sätteri with the plugins in `src/markdown/`. `/dev/markdown/`, a dev page (see “CSS”), shows `src/markdown/sample.md`, a sample article with every supported syntax. Code blocks are highlighted at build time by `src/markdown/highlight.ts`, which gives tokens role classes such as `hl-keyword` instead of inline styles; `markdown.syntaxHighlight` is off so Astro's own Shiki does not run. A paragraph that holds only a YouTube video URL (`https://youtu.be/<ID>` or `https://www.youtube.com/watch?v=<ID>`) becomes a lazily loaded `youtube-nocookie.com` player. An accordion is written as raw HTML (`<details>` and `<summary>`), and how to write one is in `docs/markdown.md`. An `<aside class="note">` or `<aside class="warning">` written as raw HTML in an article is styled as a message box (`docs/markdown.md` shows how to write one). The checkbox of a task list item gets an `aria-label` with the text of the item, and every table is wrapped in a `<div class="table-scroll" tabindex="0">` so that a table wider than the article can be scrolled, with the keyboard too (`src/markdown/a11y.ts`). A link in an article to another site opens in a new tab and ends with an arrow `↗` and a hidden text that says so; a link of only images has no arrow, and a link in a heading or written as raw HTML is left as it is (`src/markdown/external-links.ts`).

`astro build` also writes the text version of the site for command-line clients to `/text/ja.txt` and `/text/en.txt` (`src/pages/text/[lang].txt.ts`, built by `src/lib/text-site.ts`): the about text, the five latest posts, the profile links and how to get in touch (the email address and a DM on Twitter (self-proclaimed X)), with every line in 80 terminal columns. The email address and the profile links come from `src/lib/profile-links.ts`, which `/llms.txt`, the sections of the top page and, for the links, the site footer use as well.

A photo that `bun run import:articles` brought gets its width and height, so that the text does not move when it arrives, and is loaded when the reader comes near it (`src/markdown/article-images.ts`).

Unit tests (`*.test.ts` next to the code) cover logic such as the Hono routes, the blog frontmatter schema, the RSS items and the Markdown plugins; `src/lib/server/api.ts` is tested with `app.request()`, and the plugins in `src/markdown/` with Sätteri's `markdownToHtml()`. `src/test/css-source.ts` reads the CSS of a `.css` file or of the `<style>` of an `.astro` file as rules with their `@media` and `@supports` conditions (`parseCss` and the other functions), so that a test can ask which rules set a property under which condition instead of matching the text of the CSS. Pages are checked by eye instead. What still moves under `prefers-reduced-motion: reduce` is measured in a browser: `node scripts/audit/reduced-motion.mjs --root . --port 4612` uses Playwright's Chromium (`bunx playwright install chromium` if it is not installed yet) and serves the build without building it again, so run `bun run build` first. It opens every page of the build but the top pages, whose stage still fades between its sections, and `/404` at 1440px and 390px, counts the running animations and transitions after the page opens, a Tab, hovers, a scroll and clicks, and exits with 1 when any is left (build with `LINA_DEV_PAGES=1` to include the sample posts and the dev pages); `--motion no-preference` only lists them. `src/styles/reduced-motion.test.ts` fails when a rule outside `@media (prefers-reduced-motion: reduce)` in a `.css` file or in a `<style>` element of an `.astro` file under `src/`, except the stage (see “The stage”), sets `transition` or a `transition-*` property to a value other than `none`, and one of its selectors is in no rule after it in the same source that is directly in `@media (prefers-reduced-motion: reduce)` and sets `transition: none`. `node scripts/audit/external-links.mjs` reads every HTML file in headless Chromium and exits with 1 when a link to another host lacks `target="_blank"`, `rel="noopener"` or the note that says it opens in a new tab, or when a link on the site has `target="_blank"` or the note; `--skip <css>` leaves out the links inside the elements it matches. It does not run in CI.

Colors are tested the same way. `src/styles/tokens.test.ts` checks that every foreground and background token pair used for text (a translucent background is laid over each fill that can come under it) reaches 4.5:1 (WCAG AA), that the text of the stage reaches it on the grounds of the stage, and that the lines and marks that carry a meaning, such as the focus outline and the diff bars of a code block, reach 3:1, and `src/styles/hardcoded-colors.test.ts` fails when a color value (`#rrggbb`, `rgb()`, `hsl()` and the like) is written in a `.css` file other than `src/styles/tokens.css`, or in a `<style>` element or a `style`, `fill`, `stroke`, `stop-color` or `color` attribute of an `.astro` file. Use the tokens (`var(--text)` and so on) instead; inline SVG takes `currentColor`. `src/styles/token-references.test.ts` fails when a `var(--name)` without a fallback in an `.astro`, `.css` or `.ts` file under `src/` reads a custom property that no file under `src/` defines (`--font-heading`, `--font-mono-latin` and `--font-stage`, which the Fonts API defines, count as defined), because a browser does not report such a read and the property falls back to its inherited or initial value.

`bun run a11y` audits the built site in headless Chromium: every page of the build at 1440px and 390px. It fails on an axe result with `serious` or `critical` impact or any `color-contrast` result. Axe cannot decide the contrast of some text, for example over a gradient, an image, a pseudo-element or another element, so `scripts/a11y/run.ts` measures that text on a screenshot with the glyphs hidden and fails under 4.5:1 (3:1 for large text). Run `LINA_DEV_PAGES=1 bun run build` first to include the posts and the dev pages; it does not run in CI. It opens the pages without their Content Security Policy (Playwright's `bypassCSP`), which would block the style tag that hides the glyphs for the contrast check. Pass paths or `--widths` to narrow it.

The sync of the writing page (`workers/write/src/sync/`) also has a random test, `random.test.ts`. It runs the real code with stand-ins for GitHub, the storage, the screen and the clock (`fake-world.ts`): devices with several pages, a clone that pushes, requests that fail or arrive late, and pages that die at any step. It checks that no text is lost and that nothing is published or withdrawn without the button. `bun run test` tells few stories; after a change to the sync, tell many with other seeds, such as `SYNC_SEED=1000000 SYNC_RUNS=5000 bunx vitest run workers/write/src/sync/random.test.ts`. A story that fails is printed with its seed, and `SYNC_SEED=<seed> SYNC_RUNS=1` tells it again.

## 🎨 CSS

CSS is plain CSS: a few global files in `src/styles/` and a scoped `<style>` in each component.
`src/layouts/Layout.astro` imports the global files, so they apply to every page but the top page,
whose layout loads only `tokens.css`, `sr-only.css` and the CSS of the stage (see “The stage”).

| File         | Holds                                                                      |
| :----------- | :------------------------------------------------------------------------- |
| `tokens.css` | Color tokens (CSS variables). The site is always dark, so there is one set: the colors of the brand and of the pages, most of which are other names of the colors of the stage (`--stage-*`), and those of code blocks (`--code-*`) |
| `global.css` | The frame of the page (`html`, `body` and `.site-content`: no margin, the full height, and the footer at the bottom of a short page), the side padding of the page (`--page-gutter`, 16px to 64px with the width of the viewport) and the width of its content (`.page-width`: at most 1440px including the padding, centered, with `--page-gutter` on both sides, for the header, the head and the body of a page and the footer), the fonts and the variables of `html` (`--font-sans`, `--font-mono`, `--header-h`, the height of the sticky header, `--ease-out`, the easing of the movements, `--slant`, the angle of the slanted blocks, and `--cut` and `--cut-s`, the notched corners), the links (with `.link`, the underline of a link inside a text), the keyboard focus outline (none on `<main tabindex="-1">`, which the skip link focuses) and the scroll padding of the page (at the top the height of the sticky header and a gap, 8px at the bottom), which the anchors, `#main` and the focused element stop inside |
| `sr-only.css` | The classes that hide text from the eyes: `.sr-only` and `.sr-only-focusable` (hidden until it has the focus, for the skip link) |
| `parts.css` | The three shapes that the components and the articles share: the slanted label (`.slant-chip`), the slanted link at the end of a page (`.slant-button`), and an accordion (`<details>` of an article and of the table of contents on a narrow page) |

A global file holds only what several components share.
Styles that belong to one component go in that component's scoped `<style>`.
Color values are written only in `tokens.css`; other CSS, global or scoped, uses the tokens with `var(--…)`. The one exception is `black` in the masks of `src/components/site/PageHead.astro`, of `src/pages/404.astro` and of the stage, which sets only the opacity and is never drawn.
A component that must style an element outside its own markup wraps only that selector in `:global()`.
The elements that rendered Markdown outputs are styled by plain CSS files in `src/markdown/`: `article.css`, whose rules sit under `.article-body` instead of in `:global()`, and `highlight.css` for code blocks.

The design is one of a few parts: a head with contour lines and the orange band of the top page, hairlines between the parts of a page instead of boxes, and text in the fonts of the reader's device. What is not the post itself has as few words as possible. An icon without a visible text has a name for assistive technology and a `title`.

The site header (`src/components/site/SiteHeader.astro`) is on every page but the top page, which has a bar of its own (`src/components/home/TopBar.astro`). Both show the same items: `about`, `blog`, `watch`, `mia` and `contact`. In the bar each one leads to a section of the top page. In the header (`navLinks` in `src/components/site/site-nav.ts`) `blog` leads to `/blog/` and is marked as the current item there, and the others lead to their sections of the top page. On a narrow screen the logo is the face mark, so that the five items fit at every width without a menu. On the page of a post the header also has a line that shows how far the reader has read (`src/components/article/article-reading.ts`).

Breakpoints are the widths of the viewport at which a layout changes.
In `@media`, `sizes` and `matchMedia`, write the wide side of a width N as `min-width: N` and the narrow side as `max-width: N-1`, without decimals such as `767.98px`, so that a viewport of exactly N px is on the wide side. `src/styles/breakpoints.test.ts` fails on a `min-width` or `max-width` of any other value.
The breakpoints of the stage are in `em` and are not in the table (see “The stage”).

| Width    | From this width (`min-width: N`) |
| :------- | :------------------------------- |
| `768px`  | The site header has the name logo instead of the face mark, a post row has its date, title and tags on one line, and the text of an article is 17px instead of 16px |
| `1024px` | The band of the page head stands inside the page with its hatched line, and an article has the column of its table of contents |

`src/dev/components.astro` shows the components on one page, with a file for each section in `src/dev/sections/` and the data of the samples in `src/dev/samples.ts`, and `src/dev/markdown.astro` shows `src/markdown/sample.md` the way articles are rendered.
`astro dev` serves them at `/dev/components/` and `/dev/markdown/`, and `astro build` leaves them out of the build unless `LINA_DEV_PAGES=1` is set.
To check them in a build, run `LINA_DEV_PAGES=1 bun run build`.
That build also loads the posts in `src/content/blog-dev/` (see “Project Structure”), so pages that list posts, such as `/blog/`, and the page of a post, such as `/blog/dev-preview-sample/` with an older and a newer post beside it, can be checked with posts in them.
A new component adds a section file to `src/dev/sections/` and lists it in `src/dev/components.astro`, and a new Markdown syntax adds its examples to `src/markdown/sample.md`. The components of the top page (`src/components/home/`) have no samples, because they work only on the stage.

## 🎭 The stage

The top page (`/ja/`, `/en/`) is a stage that fills the window, on which Tsukusu Lina and, in the last two sections, Tsukusu Mia stand.
Each section (`#hero`, `#about`, `#blog`, `#watch`, `#mia` and `#contact`) has a pose of its own, and the camera moves from one to the next.
The text is HTML in `src/components/home/`, and the script in `src/stage/` draws the set behind it with WebGL2, without a library.
The people are not 3D models in the browser: they are pictures made beforehand, which the script fetches from `public/stage/` and puts into the set.

| Path       | Holds                                                                        |
| :--------- | :--------------------------------------------------------------------------- |
| `films/`   | Pre-rendered films, with the opacity beside the color: the opening, the way from one section to the next, such as `hero_about.bin`, and one lap around the person in each section, such as `turn_hero.bin` |
| `rigs/`    | Layered pictures of the person in each section, and of Mia in her window. The layers bend, so that the person breathes, blinks and looks around while the section is open |
| `type.bin` | The outlines of the lettering on the walls; `src/stage/gl/type-index.json` says where each one is in it, so the two change together |

`@2` and `@3` in a name are finer versions of the same file. The inline script in the `<head>` of the page (`src/stage/boot.ts`) chooses between them by the screen, the machine and the connection.

The 3D models themselves are not in this repository, and they must never be added to it.
The files in `public/stage/`, the still pictures in `src/stage/stills/` and the font in `src/stage/fonts/` are made with a private tool outside this repository. To change one, replace it with a new output of that tool.

Still pictures (`src/stage/stills/`) stand in for the stage in a browser without WebGL2, without JavaScript, and on a machine that would render it in software. They are also shown when the stage has not started after 1.5 seconds, until it has. The text is the same in every case.

The layout of the page is `src/layouts/StageLayout.astro`, and its CSS is `src/stage/stage.css`, which puts the files of `src/stage/css/` together and takes its colors from `tokens.css` like any other CSS. The order of those files matters, because the rules for other screens come after the ones that they change.
It sizes everything in `rem` and `em` and has its breakpoints in `em`, so that the page follows the text size that the reader has set, and it stops its movement in its own way, under `prefers-reduced-motion: reduce` and with a button on the page.
The tests of the breakpoints, the page width, `--header-h` and `--ease-out`, and `transition: none` therefore leave out `src/stage/` (`src/test/stage.ts`). The other tests of the CSS cover it.

`src/stage/director.ts` decides which film or picture is shown when, also while the reader keeps scrolling. `src/stage/director.test.ts` runs it in Node with a stand-in for the browser (`src/test/fake-browser.ts`) and the real files of `public/stage/`, and fails when it would freeze the page or stop in the wrong section. `src/stage/contracts.test.ts` checks the names that the components, the scripts and the inline script share only in writing, such as the ids of the sections.

## 🔤 Fonts

Fonts are self-hosted with the Astro Fonts API (`fonts` in `astro.config.mjs`). `astro build`
downloads them from Google Fonts, and pages load them from `/_astro/fonts/`, never from a font
CDN. `src/layouts/Layout.astro` emits the `@font-face` rules on every page but the top page and
sets `--font-heading` on `html`; `src/styles/global.css` builds `--font-mono` there from
`--font-mono-latin` (JetBrains Mono) and `--font-sans`. Those pages preload no font file.

| CSS variable     | Font                                                  | Weights       | Used for                                                                                                              |
| :--------------- | :---------------------------------------------------- | :------------ | :-------------------------------------------------------------------------------------------------------------------- |
| `--font-sans`    | The Japanese font of the reader's device              | 400, 700      | Everything by default: the text of an article, navigation and the rows of a list                                      |
| `--font-heading` | Zen Kaku Gothic New, only the characters of headings  | 900           | The title of a page and of a post, and the headings of an article                                                     |
| `--font-mono`    | JetBrains Mono, then `--font-sans` for Japanese       | 400-800       | The navigation, numbers, dates and code                                                                               |
| `--font-stage`   | Zen Kaku Gothic New, only the characters of the page  | 500, 700, 900 | The top page                                                                                                          |

Components use these variables and never name a font. Form controls (`button`, `input`,
`select`, `textarea`) do not inherit `font-family` from `html`, so components set
`font: inherit` on them.

`--font-heading` is a subset too: `loadHeadingTexts()` in `src/lib/blog/post-texts-source.ts` collects
the titles and the headings of the posts for the build. Google ignores the list of characters and
splits the font into about 120 chunks again when the list has more than about 1000 of them, which
works as well but adds their `@font-face` rules to every page, so the pages do not preload the font.

`--font-stage` is one file for each weight with only the characters that the top page can show. The
`@font-face` rules of the whole font, which Google splits into chunks, are 270KB in every page, too
much for a page that has to be on screen before its films. `stageGlyphs()` in `src/stage/glyphs.ts`
collects the characters for the build: the texts of the page, what Lina and Mia say, the titles of
the videos, and the titles and descriptions of the newest posts. A character that is missing there is drawn
with a font of the reader's system, so a new kind of text on the top page has to be added to it.
The titles of videos that are newer than the build bring their missing characters with them (see
“Newest videos”).
`src/layouts/StageLayout.astro` emits the rules of `--font-stage` and `--font-mono-latin`.

The large headings of the top page have a font of their own, `src/stage/fonts/stage-title.woff2`:
Zen Kaku Gothic New 900 with less space around kana and punctuation, and only the characters of the
headings. It is made with the private tool of “The stage”, and its `@font-face` rule is in
`src/stage/css/base.css`. Any other character in a heading is drawn with `--font-stage`. The title of
`/blog/` uses the same file, with a rule of its own in `src/components/blog/BlogIndex.astro`.

The files that the Fonts API downloads are WOFF2 split into unicode-range chunks, which image
renderers such as Satori cannot read. `src/lib/og/og-font.ts` downloads Zen Kaku Gothic New 900, the
weight of the headings, as one TrueType file from the same Google Fonts CSS API, in Node. Nothing is
written to the repository or to the build output.

## 🖼️ Images and caching

The pages have no raster image of `src/assets/` but the one of the sample article, which `astro build`
converts (`imageService: "compile"`), so no image is transformed at request time.
The favicons are files of the brand kit in `public/favicon/`, copied without changes, so their
URLs do not change between builds.
The face icons in `src/assets/icon/` are the SVG files of the brand kit, kept as they are:
the site header and the top page use their URLs in `<img>` elements, and `astro build` only gives the
files hashed names.

`src/lib/og/og-image.ts` draws an OGP image from a title, a language, a category and a sponsor with
Satori and sharp, in Node. It looks like the head of the page of a post: the contour lines of
`src/assets/topo.svg`, the orange band and the category chip, with the name logo
`src/assets/name-logo/t3_full_for-dark.svg` of the brand kit, kept as it is. A sponsored post
also has a "PR" chip and a row with the sponsor's name. A longer title is smaller. It breaks between
phrases, which BudouX finds, as it does on the page in Chromium. A title that is still too long and a
sponsor's name of more than one line are cut with an ellipsis.

`astro build` writes an OGP image for every post to `og/` in the build output, at `/og/blog/<slug>.png`
(`src/lib/og/og-pages.ts` gives the paths and what each image says). They are drawn in Node, because
sharp cannot be loaded in workerd, where the pages are prerendered. The endpoint
`src/pages/og/images.json.ts` lists the images, and the `ogImages()` integration in
`astro.config.mjs` draws them with `renderOgImage()` and the fonts of `src/lib/og/og-font.ts` when
the build is done, then deletes the list. The build downloads the fonts, so it needs the network, as
the Fonts API already makes it. `astro dev` does not draw the images. The OGP images of the top page
are not drawn: they are pictures of the stage, `ogp-ja.jpg` and `ogp-en.jpg` in `public/stage/`. Every
page without an image of its own, such as the list of the posts, has the one of the top page.

The picture of the sample article, `src/assets/lgtm-fullbody.webp`, is cut from v2.1, a set of
transparent PNGs of 2160 × 3840, 3840 × 2160 and 4320 × 7680 pixels that is kept outside the
repository (`~/Pictures/v2.1.zip`). Unzip the set into a new empty directory and run
`bun run import:avatars <directory>/v2.1` to write it again (`scripts/avatars/avatars.ts`). The
script crops the original to the bounds of its non-transparent pixels and shrinks it to fit in
1356 × 2390 in a lossless WebP file, because the originals are too large to commit. The output is the
same on every run.

Every file whose name carries a content hash, images and fonts included, is written to
`/_astro/`. `astro build` copies `public/_headers` to the build output, and the
Cloudflare adapter puts its `/_astro/*` rule before the rules of that file. `public/_headers`
sets the security headers on `/*` (see Project Structure) and `Cache-Control` on the `.bin` files of `/stage/` and on the images of `/img/`; every
other `Cache-Control` comes from the adapter's rule and from the Workers Static Assets default.

| Path        | `Cache-Control`                         | Set by                                  |
| :---------- | :-------------------------------------- | :-------------------------------------- |
| `/_astro/*` | `public, max-age=31536000, immutable`   | The Cloudflare adapter (`_headers` in the build output) |
| `/stage/films/*`, `/stage/rigs/*`, `/stage/type.bin`, `/img/*` | `public, max-age=604800, stale-while-revalidate=31536000` | `public/_headers` |
| HTML pages  | `public, max-age=0, must-revalidate`    | The Workers Static Assets default (with an `ETag`) |
| `/favicon/*`, `/stage/*.jpg` | `public, max-age=0, must-revalidate`   | The Workers Static Assets default (with an `ETag`) |

HTML is revalidated on every request, so a deploy shows up at once and a page never points
at hashed files that the deploy removed. The adapter skips its rule when a `_headers` file in
`public/` already sets `Cache-Control` on a rule that matches `/_astro/*`, such as `/*`.
`public/_headers` must therefore not set `Cache-Control` on `/*`, or the hashed files lose
their long cache; a test in `src/lib/server/api.test.ts` fails when it does.

The files of the stage keep their names when they change, so the URLs that the page fetches carry a
version as the query, such as `/stage/films/hero_about.bin?1a2b3c4d` (`stageAsset` in
`src/stage/assets.ts`). It is the start of a hash of all `.bin` files in `public/stage/`, which
`linaStage()` in `astro.config.mjs` works out, so a browser fetches the files again as soon as one of
them has changed. They are not `immutable`, because a visitor who comes while a deploy is spreading
can get the old file, or a 404, at the new URL. The OGP images of the top page have no version, so they keep
the default, like the favicons.

The images of the articles are in `/img/`, with the same `Cache-Control`. `scripts/import/` writes them
to `public/img/<hash>.webp` before the build. The hash is that of the image as the author put it in
the article, so the URL stays when the conversion changes; Nostr and Zenn show the same URLs.

## 🔎 Sitemap and robots.txt

`astro build` writes `/sitemap-index.xml` and the sitemap it lists with `@astrojs/sitemap` (`sitemap()` in `astro.config.mjs`).
The sitemap lists `/blog/` and the pages below it, and the pages of `src/pages/[lang]/` in every locale, whose entries link the same page in the other locales and `/` as `x-default` (`xhtml:link`).
`src/lib/sitemap.ts` leaves out the dev pages under `/dev/` and every URL that does not end with `/`, such as `/llms.txt` and `/rss.xml`; the integration leaves out the 404 page.
`/robots.txt` (`src/pages/robots.txt.ts`) is prerendered like `/llms.txt`.
It allows every crawler, AI crawlers such as GPTBot and ClaudeBot included, and points to the sitemap with an absolute URL.

Cloudflare can block AI crawlers in front of the Worker and rewrite `/robots.txt`.
Before the site goes public, open the `ikili.pro` zone in the Cloudflare dashboard and turn these off:

1. Security > Settings, filtered by "Bot traffic": turn off "Set your preference to block training in robots.txt" (managed robots.txt, which prepends rules that disallow AI crawlers to `/robots.txt`). See https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/.
2. On the same page, allow every category in "Configure AI bot policies", and turn off the older "Block AI bots" if it is still shown (https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/).
3. In AI Crawl Control, set the action of every crawler that shows Block to Allow (https://developers.cloudflare.com/ai-crawl-control/features/manage-ai-crawlers/).
4. Check that `curl -fsS https://ikili.pro/robots.txt` prints the same text as `robots.txt` in the build output.

## 🔒 Content Security Policy

`security.csp` in `astro.config.mjs` makes `astro build` write each page's Content Security
Policy into a `<meta http-equiv="content-security-policy">` at the end of `<head>`. Astro fills
`script-src` and `style-src` with the hashes of the scripts and styles it bundles and adds
`font-src 'self'` for the fonts. The config adds the rest:

| Directive    | Value set in `astro.config.mjs`                                         | For                                  |
| :----------- | :---------------------------------------------------------------------- | :----------------------------------- |
| `img-src`    | `'self' https://ikili.pro https://i.ytimg.com`                          | Article images and YouTube thumbnails |
| `script-src` | The hash of the boot script of the stage                                | The script that starts the top page  |
| `frame-src`  | `https://www.youtube-nocookie.com`                                      | Article videos |

The boot script of the stage (`stageBootScript()` in `src/stage/boot.ts`) is rendered with
`is:inline`, which Astro does not hash, so `astro.config.mjs` computes its SHA-256 hash from the same
text instead of writing the value. The script comes before the `<meta>`, which applies only to what
follows it, so the hash has no effect while the policy is a `<meta>`; it is there so that the same
policy also works as a header.

No element has a `style` attribute, and the policy allows none: `styleDirective` is not set,
so `style-src` holds only `'self'` and the hashes of `<style>` elements. Pass values with classes
instead.
`src/styles/style-attributes.test.ts` fails when an `.astro` file has a `style` attribute or
`define:vars`, which Astro renders as `style` attributes.

`frame-ancestors` has no effect in a `<meta>`, so `public/_headers` and `src/lib/server/api.ts` send it as
the `Content-Security-Policy` header, which holds nothing else. The header and the `<meta>`
therefore never need the same hashes.

To check the policy, run `bun run preview:worker` and open the pages: the console of the browser
lists the violations.

## ✍️ The writing page

`workers/write/` is the page that articles are written with, on the phone and on the PC. It has no server: the browser keeps the articles in IndexedDB and exchanges them with the private repository through the API of GitHub, with a fine-grained token that is pasted into the page once per device. It is on an origin of its own so that nothing on ikili.pro can read the token.

- It opens and saves without a network, and syncs when the network is back. A service worker keeps its files.
- Drafts are committed by themselves, with `[skip ci]`. A published article is committed only by its buttons, which start the workflow.
- Two devices may edit the same article: the fields and lines are merged, and a clash makes a copy.
- The marks of Markdown are hidden until the cursor comes to them (`src/editor/looks.ts`). The text is always the Markdown itself, and nothing in it is drawn as HTML.
- The service worker does not replace an open page. Before a button takes effect, the page compares its version with `/version.json` and loads the newest one, because it has to check an article with the same code as `scripts/import/`.

`src/sync/` holds the rules. Its functions get GitHub, the storage, the screen and the clock from outside (`src/sync/ports.ts`), so that its random test (see “Project Structure”) can run them with stand-ins.

`bun run dev:write` starts it at `localhost:8788`. It asks for a token there too; use one for a repository that you can throw away.

## 🧰 Tools

`flake.nix` pins Bun and Node.js, and CI uses the same versions. With Nix and [direnv](https://direnv.net/), run `direnv allow` once and the tools are on `PATH` in this directory; without direnv, run `nix develop`. `nix flake update` moves both to the newest versions in nixpkgs. The other tools (cf, Biome, TypeScript and so on) are in `package.json`.

Where Nix does not run, such as Windows, install Bun and a Node.js that satisfies `engines` in `package.json`.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command               | Action                                              |
| :-------------------- | :-------------------------------------------------- |
| `bun install`         | Installs dependencies                               |
| `bun dev`             | Starts local dev server at `localhost:4321`         |
| `bun run build`       | Builds the site to `.cloudflare/output/v1/`         |
| `bun run build:write` | Builds the writing page to `workers/write/.cloudflare/output/v1/` |
| `bun run dev:write`   | Starts the writing page at `localhost:8788` (see “The writing page”) |
| `bun preview`         | Previews the build locally in `workerd`             |
| `bun run preview:worker` | Builds, then serves the built Worker with `astro preview` |
| `bun run format`      | Formats files with Biome                            |
| `bun run lint`        | Lints files with Biome                              |
| `bun run check`       | Runs Biome formatting, lint and import checks       |
| `bun run typecheck`   | Checks the types of `.ts` and `.astro` files with TypeScript 7 |
| `bun run test`        | Runs unit tests with Vitest                         |
| `bun run import:articles --from <clone>` | Checks the published articles of a clone of the article repository and writes them to `src/content/blog/` and `public/img/`; with `--local` their images also show before they are deployed |
| `bun run deliver check --history <clone> --known <file>` | Before the build: writes the slugs in the history of the article repository to `<file>`, and fails when Nostr or Zenn would withdraw an article that was never in it. Sends nothing |
| `bun run deliver run --known <file>` | Makes Nostr and zenn-contents hold the articles of `src/content/blog/` (`NOSTR_BUNKER_URL`, `NOSTR_CLIENT_KEY`, `NOSTR_INDEX_RELAYS`, `ZENN_GITHUB_TOKEN`; a place that is not set is left out). The result is JSON on stdout |
| `bun run a11y [path...]` | Audits the build with axe and a contrast check (build with `LINA_DEV_PAGES=1` first) |
| `bun run lighthouse`  | Measures four pages of the build with Lighthouse CI (see "CI and deployment") |
| `bun run import:avatars <dir>` | Makes the picture of the sample article in `src/assets/` from the v2.1 originals in `<dir>` |
| `bun astro ...`       | Runs CLI commands like `astro add`, `astro sync`    |

Biome formats the expressions of an `.astro` file (`{items.map((item) => (…))}`) too: the elements inside one are indented from the line of its `{`.

```astro
<ul>
  {items.map((item) => (
    <li>
      <a href={item.href}>{item.label}</a>
    </li>
  ))}
</ul>
```

CI fails on any other form. `bun run check --write` rewrites it.

`bun run typecheck` runs `tsc` of TypeScript 7 instead of `astro check`, which needs TypeScript 6. `tsc` reads `.astro` files through `@astrojs/ts-content-mapper` (`contentMappers` in `tsconfig.json`), and it ignores that package without `--runExternalCode`.

Biome does not format or lint Markdown (`markdown` in `biome.json`), because the formatter breaks the nested keys of a frontmatter (`sponsor`).

## 🚢 CI and deployment

GitHub Actions runs four workflows:

- `.github/workflows/ci.yml` runs on every pull request: `biome ci`, `bun run typecheck`, `bun run test`, `bun run build` and `bun run build:write`.
- `.github/workflows/lighthouse.yml` runs on every pull request: it builds the site with
  `LINA_DEV_PAGES=1`, measures `/ja/`, `/en/`, `/blog/` and `/blog/dev-preview-sample/` served
  by `astro preview` with Lighthouse CI as mobile (three runs each, set in `lighthouserc.cjs`) and
  writes the scores of Performance, Accessibility, Best Practices and SEO to the job summary
  (Actions > the run > Summary). A Performance score under the page's target in
  `lighthouserc.cjs` fails the job: the target of `/blog/` is 95 and those of `/ja/`, `/en/` and
  `/blog/dev-preview-sample/` are lower. A score of another category under 95 only makes a
  warning in the log.
- `.github/workflows/deploy.yml` imports the published articles, builds the site and the writing page, runs `cf deploy --prebuilt` for both and sends the articles to Nostr and Zenn (`docs/articles.md`). It is a reusable workflow, which the workflow of the private repository of the articles (`scripts/articles-repo/publish.yml`) calls on a push there. A running deploy always finishes; if several runs are queued meanwhile, only the latest waiting run is kept. For now it stops after the build, until `deploy` in `publish.yml` is set to `true`.
- `.github/workflows/start-publish.yml` runs on every push to `main` and starts the workflow of the repository of the articles, so that a change of the site is deployed too.

Check the Worker locally with `bun run preview:worker`, which builds the site and serves it with `astro preview` at `localhost:4321` (static pages, `/api/*` and the other Hono routes).

Run Lighthouse CI locally with `LINA_DEV_PAGES=1 bun run build` and then `bun run lighthouse`,
which starts `astro preview` itself (on port 4321, or on `LHCI_PORT`) and keeps the reports in `.lighthouseci/`, which git ignores. Set `CHROME_PATH` if Chrome
is not found.
`bun scripts/lighthouse/report.ts` prints the table that the workflow writes to the job summary.

The deploy needs secrets for Cloudflare, Nostr and Zenn, which are registered in the repository of the articles, and `start-publish.yml` needs a token in this one. [docs/articles.md](docs/articles.md) lists them and says how to prepare the repository of the articles.

## 🎰 The answer to curl

`curl ikili.pro` plays a show of about five seconds in the terminal: the name logo is typed and shatters, the camera flies through the mouth of the face mark, the card of Lina lands line by line, and a draw decides between R (80%), SR (19.5%) and SSR (0.5%). It ends as a card that stays on the screen.

Nothing runs on the side of the visitor. curl writes what it receives to the terminal as it arrives, so the response is a list of escape sequences with a pause after each. The parts are:

- `astro build` draws every outcome in every language in Node, in the `linaCurlShow()` Vite plugin of `astro.config.mjs`, because sharp cannot be loaded in workerd. The endpoints in `src/pages/ansi/` are prerendered to `/ansi/show/<locale>-<tier>.bin` (`src/lib/curl-show/pack.ts` describes the format) and to `/ansi/card/<locale>.txt`, the card without movement.
- The route of `/` in `src/lib/server/api.ts` draws an outcome (`src/lib/curl-show/tiers.ts`), reads its file through the `ASSETS` binding and sends it on time (`src/lib/curl-show/play.ts`).

Only curl gets the show. Wget saves the answer to a file, and HTTPie and xh print it when it is complete, so they get the card. `curl ikili.pro/still` gets the card too: it is for those who do not want movement, and for a file or a pager. Without the file of the show the answer is the card, without the card it is the text version `/text/<locale>.txt`, and without that a short notice with the top page's URL and status 503. The language follows `Accept-Language`, as for browsers (`curl -H 'Accept-Language: en' ikili.pro`).

What to keep when the show changes, which the unit tests check:

- At most 50 sends. The free plan of Workers allows 10 ms of CPU time for a request, and the number of sends is what uses it. Measured on Cloudflare on 2026-12-26 with 50 requests each, the R show (49 sends) took 6 ms in the median and 12 ms at most, and the SSR show 8 ms and 14 ms; 8 of the 101 requests went over 10 ms, and all of them were sent to the end. Cloudflare lets a Worker go over the limit now and then, but ends it when that happens all the time, so there is no room for more sends: an earlier version with 205 sends took 16 ms in the median and went over the limit every time.
- No more than three flashes in a second, counted as WCAG 2.3.1 does.
- After every send the terminal wraps lines and shows the cursor again, so that Ctrl+C leaves it usable. During the two moments when the whole terminal is reversed (about 0.2 seconds together), Ctrl+C leaves it reversed until `reset`.

The picture is 80 columns wide and 20 rows high, so a terminal needs 21 rows.

## 📺 Newest videos

The top page shows the four newest videos of the channel. They are in the page twice over:

- `astro build` reads the YouTube RSS feed (`astro.config.mjs`) and writes the videos into the
  page. When the feed cannot be read, it writes the ones chosen by hand in
  `src/lib/youtube/featured-videos.ts`.
- When the page is opened, it asks `GET /api/videos` (`src/lib/server/api.ts`) and replaces them with
  those that the channel has now (`src/stage/ui/tv.ts`), so a new video needs no deploy. The page
  cannot read the feed itself, because YouTube does not allow the pages of other sites to.

| Status | Body | When |
| :-- | :-- | :-- |
| 200 | `{"videos":[…],"large":true,"fonts":[…]}` | The videos (`NewestVideos` in `src/lib/youtube/newest-videos.ts`) |
| 503 | `{"ok":false,"error":"unavailable"}` | The feed could not be read. The page keeps the videos of the build |

Each data center of Cloudflare keeps the answer for five minutes and a browser for one, so a new
video is on the page a few minutes after it came out. The feed also lists Shorts. `fonts` holds the characters of the
titles that `--font-stage` does not have, for each weight, as a small font from Google Fonts; it is
empty as long as the videos are those of the build.

Workers Caching (`cache` in `cloudflare.config.ts`) is not used for this: it would also bill the requests
for static files, which are free without it.

## 📚 Docs

- [Articles and publishing](docs/articles.md) (in Japanese): where an article is and its frontmatter, publishing and taking down, images, the checks, what the site, Nostr and Zenn get, reading the result and trying again, and the preparation with the list of secrets.
- [Writing an article body](docs/markdown.md) (in Japanese): the Markdown of an article, the message boxes and the accordion written as raw HTML, and the rules that HTML follows.

## 📄 License

The source code is released under the [MIT License](LICENSE).

The following are not covered by the MIT License. All rights are reserved by Tsukusu Lina:

- The characters Tsukusu Lina and Tsukusu Mia, and images and films that depict them or the ikili.pro brand, such as illustrations, logos and pixel art, wherever they are in this repository (for example `public/`, `src/assets/` and `src/stage/stills/`)
- Blog posts and other written content published on the site

The outlines in `src/assets/curl-show/ssr.svg` are the letters S and R of Noto Sans CJK JP Black, which is under the SIL Open Font License 1.1.

The font in `src/stage/fonts/` is not covered by the MIT License either. It is made from Zen Kaku Gothic New and is under the SIL Open Font License 1.1 ([src/stage/fonts/LICENSE.txt](src/stage/fonts/LICENSE.txt)).
