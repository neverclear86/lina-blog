# The site

How the pages of [ikili.pro](https://ikili.pro) are made and served. How they look is in [css.md](css.md), and the top page is in [stage.md](stage.md).

## What answers a request

Every page is prerendered, so most requests are answered with a file and never start the Worker.

| Request | Answered by |
| :-- | :-- |
| `/`, `/still` and `/api/*` | The Worker (`assets.runWorkerFirst` in `cloudflare.config.ts`) |
| Any other path with a file | Workers Static Assets |
| A `GET` for a path with no file | Workers Static Assets, with `/404.html` (`src/pages/404.astro`) and the status 404 (`assets.notFoundHandling`) |

There are two Hono apps, and both have the routes of `src/lib/server/api.ts`:

- `src/worker.ts` is the Worker of a build. It has nothing but the routes.
- `src/fetch.ts` has Astro's handlers behind the routes. `astro dev` and the prerendering of a build run it, because they make the pages. Astro calls it with the request only, so it passes on the bindings and secrets (`env` from `cloudflare:workers`).

Astro is left out of `src/worker.ts` because the pages are files by then. With Astro the Worker was three times as large and took nine times as long to load (measured in Node on 2026-12-26). Two rules follow:

- **No page can export `prerender = false`.** The Worker could not make it, so `prerenderPages()` in `astro.config.mjs` fails the build.
- **`/` has no page in `src/pages/`.** The route answers it.

## The routes of the Worker

| Route | Answer |
| :-- | :-- |
| `/` and `/still` for a browser | A redirect to `/en/` when `Accept-Language` prefers English over Japanese, and to `/ja/` otherwise |
| `/` and `/still` for a command-line client | A picture for the terminal (see [curl.md](curl.md)) |
| `/api/videos` | The newest videos of the top page (see [stage.md](stage.md#newest-videos)) |
| `/api/health` | `{"ok":true}` |
| Any other request that reaches the Worker, such as `/api/nope` or a `POST` to `/` | The 404 page, read through the `ASSETS` binding |

The answers of `/` and `/still` depend on `User-Agent` (`src/lib/server/user-agent.ts`) and `Accept-Language`, so they carry `Vary` with both.

### Security headers

The rule for `/*` in `public/_headers` sets the security headers of the static files. It does not reach the Worker, so `src/lib/server/api.ts` adds the same values to every answer of its routes with Hono's `secureHeaders()`. `src/lib/server/api.test.ts` checks that both agree. The other headers that `secureHeaders()` sets, such as `Cross-Origin-Opener-Policy`, keep Hono's defaults.

## Languages

A page that exists in every language is in `src/pages/[lang]/` and is generated once for each locale in `src/i18n/locales.ts` (`/ja/`, `/en/`). Its texts come from `src/i18n/ui.ts`. The top page is the only one now, and its bar links to the other language.

The blog is only in Japanese. It is under `/blog/`, without a language prefix.

Every page has a canonical link and hreflang alternates as absolute URLs (`src/i18n/paths.ts`). A page under `[lang]/` lists itself in each locale and `/` as `x-default`. A page without a prefix lists only itself, in Japanese.

`astro build` warns that the project does not call Astro's `i18n()` handler. It is in `src/fetch.ts`, but it is never reached. That is on purpose, because it would answer 404 for the paths without a prefix.

## The blog

The posts are Markdown files in `src/content/blog/`. `bun run import:articles` writes them there from the private repository of the articles, and Git ignores them. [articles.md](articles.md) (in Japanese) says how they are written and published.

- **Tags.** There are only two, 技術 and 日記, and each has a page, `/blog/tags/tech/` and `/blog/tags/diary/`, also while it has no post.
- **Series and topics.** A post can be a part of a series and have topics, which are free words shown as `#Minecraft`. `src/lib/blog/post-groups.ts` makes the pages `/blog/series/<slug>/` and `/blog/topics/<slug>/` from the posts and numbers the parts of a series by their dates.
- **The list.** It shows only the newest part of each series. The rows of the others are in the HTML with `hidden`, because the search (`src/components/blog/PostSearch.astro`) works on the rows of the page and asks no server.
- **The link to Nostr.** The head of a post has the link `nostr ↗` after the date and the reading time. It opens the article on njump (`nostrArticleUrl` in `src/lib/blog/nostr-address.ts`).

`src/content/blog-dev/` holds posts for checking how the pages look. They are loaded only by `astro dev` and by a build with `LINA_DEV_PAGES=1` (see [css.md](css.md#samples)).

## Markdown

Sätteri renders the articles, with the plugins in `src/markdown/` (`markdown` in `astro.config.mjs`). [markdown.md](markdown.md) (in Japanese) says what an article can hold.

| File | What it does |
| :-- | :-- |
| `highlight.ts` | Highlights the code at build time, with role classes such as `hl-keyword` instead of inline styles. Astro's own Shiki is off |
| `code-filename.ts` | Shows the file name that is written after the language of a code block |
| `youtube.ts` | Turns a paragraph that holds only the URL of a YouTube video into a player that loads as the reader comes near it |
| `article-images.ts` | Gives the photos that the import wrote their size, so that the text does not move when they arrive, and loads them as the reader comes near |
| `external-links.ts` | Opens a link to another site in a new tab, with an arrow and a note for screen readers |
| `table-align.ts` | Turns the alignment of a table column from a `style` attribute, which the Content Security Policy blocks, into a class |
| `a11y.ts` | Names the checkboxes of a task list, and wraps every table so that it can be scrolled with the keyboard |

`src/markdown/sample.md` is an article with every supported syntax. The dev page `/dev/markdown/` shows it.

## Files for machines

The build writes them, like the pages.

| URL | Made by | Holds |
| :-- | :-- | :-- |
| `/rss.xml` | `src/lib/blog/blog-rss.ts` | The posts |
| `/llms.txt` | `src/lib/llms.ts` | What the site is, for language models |
| `/text/ja.txt`, `/text/en.txt` | `src/lib/text-site.ts` | The site as text of 80 columns: the profile, the five latest posts, the links and how to get in touch. It is what command-line clients get when the card cannot be read |
| `/sitemap-index.xml` | `@astrojs/sitemap` | The pages of the blog, and the top pages with the same page in the other language and `/` as `x-default`. `src/lib/sitemap.ts` leaves out the dev pages and every URL that does not end with `/` |
| `/robots.txt` | `src/pages/robots.txt.ts` | Allows every crawler, those of AI included, and names the sitemap. Cloudflare can change it (see [deployment.md](deployment.md#settings-of-cloudflare)) |

The email address and the profile links are in `src/lib/profile-links.ts`. Only the commands `github` and `zenn` of the prompt on the top page have their addresses in `src/stage/lines.ts`.

## Images

- **The photos of the articles** are in `/img/<hash>.webp`. `scripts/import/` writes them to `public/img/` before the build. The hash is that of the image as the author put it in the article, so the URL stays when the conversion changes. Nostr and Zenn show the same URLs.
- **The OGP images of the posts** are in `/og/blog/<slug>.png`. `src/lib/og/og-image.ts` draws them with Satori and sharp, to look like the head of the page of the post. sharp cannot be loaded in workerd, where the pages are prerendered, so `src/pages/og/images.json.ts` only lists the images, and `ogImages()` in `astro.config.mjs` draws them in Node when the build is done and deletes the list. `astro dev` does not draw them.
- **The OGP images of the other pages** are `ogp-ja.jpg` and `ogp-en.jpg` in `public/stage/`, pictures of the stage.
- **The favicons** in `public/favicon/` and the face mark in `src/assets/icon/` are files of the brand kit, kept as they are.
- **The picture of the sample article**, `src/assets/lgtm-fullbody.webp`, is cut from v2.1, a set of transparent PNGs that is too large to commit (`~/Pictures/v2.1.zip`). To make it again, unzip the set into a new directory and run `bun run import:avatars <directory>/v2.1`.

## Caching

| Path | `Cache-Control` | Set by |
| :-- | :-- | :-- |
| `/_astro/*`, the files with a hash in their name | `public, max-age=31536000, immutable` | The Cloudflare adapter |
| `/stage/films/*`, `/stage/rigs/*`, `/stage/type.bin`, `/img/*` | `public, max-age=604800, stale-while-revalidate=31536000` | `public/_headers` |
| Every other file, such as the pages | `public, max-age=0, must-revalidate` | The default of Workers Static Assets, with an `ETag` |

The Worker sets the header of its own answers (`src/lib/server/api.ts`).

A page is asked for again on every visit, so a deploy shows at once and a page never names a hashed file that is gone.

`public/_headers` must not set `Cache-Control` on `/*`. The adapter would then leave out its rule for `/_astro/*`. A test in `src/lib/server/api.test.ts` fails when it does.

The films and pictures of the stage keep their names when they change, so their URLs carry a version, such as `/stage/films/hero_about.bin?1a2b3c4d` (`stageAsset` in `src/stage/assets.ts`). It is the start of a hash of all `.bin` files in `public/stage/` (`stageFilesVersion()` in `astro.config.mjs`). They are not `immutable`, because a visitor who comes while a deploy is spreading can get the old file, or a 404, at the new URL.

## Content Security Policy

`security.csp` in `astro.config.mjs` makes `astro build` write the policy of each page into a `<meta>` in its `<head>`. Astro fills in the hashes of the scripts and styles that it bundles, and `font-src 'self'`. The config adds the rest:

| Directive | Added value | For |
| :-- | :-- | :-- |
| `img-src` | `'self' https://ikili.pro https://i.ytimg.com` | The photos of the articles and the thumbnails of YouTube |
| `frame-src` | `https://www.youtube-nocookie.com` | The videos in the articles |
| `script-src` | The hash of `stageBootScript()` (`src/stage/boot.ts`) | The script that starts the top page. Astro does not hash an `is:inline` script. It runs before the `<meta>`, so the hash matters only if the policy becomes a header |

- **No element can have a `style` attribute.** The policy allows none, so values are passed with classes. `src/styles/style-attributes.test.ts` fails on a `style` attribute and on `define:vars`, which Astro renders as one.
- `frame-ancestors` has no effect in a `<meta>`, so it is in the header `Content-Security-Policy` (see [Security headers](#security-headers)), which holds nothing else.

To check the policy, run `bun run preview:worker` and open the pages. The console of the browser lists what was blocked.
