# Development

How to run the site, and where things are.

## Getting started

`flake.nix` pins Bun and Node.js for x86_64 Linux. With Nix and [direnv](https://direnv.net/), run `direnv allow` once and both are on `PATH` in this directory. Without direnv, run `nix develop`. On any other system, install Bun and a Node.js that satisfies `engines` in `package.json`. Everything else is in `package.json`.

```sh
bun install
bun dev
```

`nix flake update` moves Bun and Node.js to the newest versions in nixpkgs.

## Commands

Run them from the root of the repository.

| Command | Does |
| :-- | :-- |
| `bun dev` | Starts the dev server at `localhost:4321` |
| `bun run dev:write` | Starts the writing page at `localhost:8788` |
| `bun run build` | Builds the site to `.cloudflare/output/v1/`. With `LINA_DEV_PAGES=1` it includes the sample pages and posts |
| `bun run build:write` | Builds the writing page to `workers/write/.cloudflare/output/v1/` |
| `bun preview` | Serves the last build with its Worker |
| `bun run preview:worker` | Builds, and then does the same |
| `bun run check` | Checks formatting, lint and the order of imports. `--write` corrects them |
| `bun run typecheck` | Checks the types of `.ts` and `.astro` files |
| `bun run test` | Runs the unit tests |
| `bun run a11y [path...]` | Audits the accessibility of the build in a browser |
| `bun run lighthouse` | Measures the build with Lighthouse |
| `bun run import:articles --from <clone>` | Brings the published articles of a clone into the site |
| `bun run deliver check`, `bun run deliver run` | Compares Nostr and Zenn with the articles, and sends what differs |
| `bun run import:avatars <directory>` | Makes the picture of the sample article from the originals |

## Documents

| Document | About |
| :-- | :-- |
| [site.md](site.md) | What the Worker answers and what is a file, languages, the blog, Markdown, images, caching and the Content Security Policy |
| [css.md](css.md) | The rules of the CSS, the breakpoints, the fonts and the sample pages |
| [stage.md](stage.md) | The top page: the stage, its pictures and its videos |
| [curl.md](curl.md) | What `curl ikili.pro` answers |
| [writing-page.md](writing-page.md) | The page that articles are written with, and the test of its sync |
| [testing.md](testing.md) | The tests, and the checks in a browser |
| [deployment.md](deployment.md) | The workflows, a deploy step by step, and the settings of Cloudflare |
| [articles.md](articles.md) (in Japanese) | An article from the draft to its withdrawal, and the preparation with the list of secrets |
| [markdown.md](markdown.md) (in Japanese) | What the body of an article can hold |

The documents about the code are in English, and those for writing articles are in Japanese. Agents start from [AGENTS.md](../AGENTS.md).

## Project structure

```text
/
├── docs/               # The documents above
│   └── images/         # The pictures of the README
├── public/             # Files copied as they are, with `_headers`, the headers of the static files
│   ├── favicon/        # The favicons of the brand kit
│   └── stage/          # What the stage fetches, the OGP images of the top page, and the licenses of its fonts
│       ├── films/      # Films of the movements
│       └── rigs/       # Layered pictures of the people
├── scripts/            # Scripts that run outside the site build
│   ├── a11y/           # `bun run a11y`
│   ├── articles-repo/  # Prepares the private repository of the articles
│   ├── audit/          # Checks run by hand: movement, and links that leave the site
│   ├── avatars/        # `bun run import:avatars`
│   ├── deliver/        # `bun run deliver`: makes Nostr and Zenn hold the published articles
│   ├── import/         # `bun run import:articles`: brings the published articles into the site
│   └── lighthouse/     # The table of the Lighthouse scores
├── src/                # The site. `worker.ts` is the Worker of a build, `fetch.ts` makes the pages, `content.config.ts` defines the posts
│   ├── assets/         # Images that Astro processes
│   │   ├── curl-show/  # The letters S S R for the answer to curl
│   │   ├── icon/       # The face mark of the brand kit
│   │   └── name-logo/  # The name logos
│   ├── components/     # Astro components, with their scripts and tests
│   │   ├── article/    # The page of a post
│   │   ├── blog/       # The lists of posts
│   │   ├── home/       # The top page
│   │   ├── icons/      # The logos of the profiles and the feed
│   │   └── site/       # What several pages use: header, footer, page head
│   ├── content/        # The posts
│   │   ├── blog/       # The published articles, written by the import and ignored by Git
│   │   └── blog-dev/   # Posts for checking how pages look
│   ├── dev/            # The dev pages /dev/components/ and /dev/markdown/
│   │   └── sections/   # The sections of /dev/components/
│   ├── i18n/           # The languages, the paths in each of them, and the texts
│   ├── layouts/        # The layouts, and the tags of `<head>`
│   ├── lib/            # Modules that are not components or pages
│   │   ├── article/    # An article as text: its YAML, its checks, and its form on Nostr and Zenn
│   │   ├── blog/       # The posts: the schema, the lists, the series, the search and RSS
│   │   ├── curl-show/  # The answer to curl
│   │   ├── github/     # Reading and writing a repository through the API of GitHub
│   │   ├── nostr/      # The relays and the remote signer (NIP-46)
│   │   ├── og/         # The OGP images
│   │   ├── server/     # The routes of the Worker
│   │   └── youtube/    # The videos of the top page
│   ├── markdown/       # The plugins and the CSS of an article, and the sample article
│   ├── pages/          # A file for each URL
│   │   ├── [lang]/     # The pages that exist in every language
│   │   ├── ansi/       # The files of the answer to curl
│   │   ├── blog/       # /blog/ and everything below it
│   │   ├── og/         # The list of the OGP images to draw
│   │   └── text/       # The text version of the site
│   ├── stage/          # The stage of the top page
│   │   ├── css/        # Its CSS
│   │   ├── fonts/      # The font of its large headings
│   │   ├── gl/         # Its drawing
│   │   ├── stills/     # Still pictures for a browser that cannot run it
│   │   └── ui/         # What the reader operates
│   ├── styles/         # The CSS that every page shares
│   ├── test/           # Helpers for the tests, and the tests of these documents
│   └── types/          # Types of modules that no package declares
└── workers/
    └── write/          # The writing page
        ├── build/      # Its Vite plugin
        ├── public/     # Its headers, icons and manifest
        └── src/        # Its code
            ├── editor/ # The editor
            ├── photo/  # Preparing a photo
            ├── shell/  # The service worker and the version
            ├── sync/   # The articles on the device and on GitHub
            └── ui/     # The screens
```

`src/content/blog/` is in the tree although Git ignores it. Below `src/pages/<name>/`, a directory is a part of a URL and is not in the tree.
