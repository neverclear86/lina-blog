// @ts-check
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import cloudflare from "@astrojs/cloudflare";
import { satteri } from "@astrojs/markdown-satteri";
import sitemap from "@astrojs/sitemap";
import { defineConfig, fontProviders } from "astro/config";
import { devPages, devPagesEnabled } from "./src/dev/dev-pages.ts";
import { DEFAULT_LOCALE, LOCALES } from "./src/i18n/locales.ts";
import { ui } from "./src/i18n/ui.ts";
import { renderAnsiArt, renderPlainArt } from "./src/lib/ansi-art/ansi-art.ts";
import { decodeAnsiArtSource } from "./src/lib/ansi-art/ansi-art-source.ts";
import {
  loadHeadingTexts,
  loadPostTexts,
} from "./src/lib/blog/post-texts-source.ts";
import { loadNostrPublishedSlugs } from "./src/lib/blog/published-articles-source.ts";
import { glyphsOf } from "./src/lib/glyphs.ts";
import { loadOgFonts } from "./src/lib/og/og-font.ts";
import { renderOgImage } from "./src/lib/og/og-image.ts";
import { OG_IMAGES_LIST_PATH } from "./src/lib/og/og-pages.ts";
import { isSitemapPage, withXDefault } from "./src/lib/sitemap.ts";
import { SHOWN_VIDEOS, topVideos } from "./src/lib/youtube/featured-videos.ts";
import {
  fetchLatestVideos,
  hasLargeThumbnail,
} from "./src/lib/youtube/youtube-feed.ts";
import { tableScroll, taskItemLabel } from "./src/markdown/a11y.ts";
import { codeFilename } from "./src/markdown/code-filename.ts";
import { externalLinks } from "./src/markdown/external-links.ts";
import { MARKDOWN_FEATURES } from "./src/markdown/features.ts";
import { highlightCodeBlocks } from "./src/markdown/highlight.ts";
import { tableAlignToClass } from "./src/markdown/table-align.ts";
import { youtubeEmbed } from "./src/markdown/youtube.ts";
import { stageBootScript } from "./src/stage/boot.ts";
import { stageGlyphs } from "./src/stage/glyphs.ts";

/** Same pattern Astro uses to read a page's `export const prerender`. */
const PRERENDER_EXPORT = /^\s*export\s+const\s+prerender\s*=\s*(true|false);?/m;

/**
 * Prerenders every page that does not export `prerender` itself.
 *
 * `output: 'server'` makes Astro always build the Worker, which the Hono app in
 * `src/fetch.ts` needs even when every page is static. In that mode Astro defaults
 * pages to on-demand rendering, so this integration restores prerendering as the
 * default. A page opts out with `export const prerender = false`.
 * @returns {import('astro').AstroIntegration}
 */
function prerenderByDefault() {
  /** @type {URL} */
  let root;
  return {
    name: "prerender-by-default",
    hooks: {
      "astro:config:setup": ({ config }) => {
        root = config.root;
      },
      "astro:route:setup": ({ route }) => {
        // Routes whose component is not a file in this project, such as the ones Astro
        // injects, keep their own setting.
        const file = new URL(route.component, root);
        if (!existsSync(file)) return;
        const source = readFileSync(file, "utf8");
        if (!PRERENDER_EXPORT.test(source)) {
          route.prerender = true;
        }
      },
    },
  };
}

/** Virtual module with the text art of `/ansi/`, built by `linaAnsiArt()`. */
const ANSI_ART_MODULE = "virtual:lina-ansi-art";

/**
 * Builds the text art of Lina (`ANSI_ART_SOURCE` in `src/lib/ansi-art/ansi-art-source.ts`) for
 * terminals as the virtual module `virtual:lina-ansi-art`, which exports `ansiArt` (24-bit
 * color) and `plainArt` (no escape sequences).
 *
 * The endpoints in `src/pages/ansi/` are prerendered in workerd, which cannot load sharp, so
 * the illustration is decoded and resized here, in Node, and the endpoints only return the
 * strings. The image is resized to `ANSI_ART_MAX_COLUMNS` pixels wide, so every line of the
 * art fits in 80 columns.
 * @returns {import('vite').Plugin}
 */
function linaAnsiArt() {
  const resolvedId = `\0${ANSI_ART_MODULE}`;
  return {
    name: "lina-ansi-art",
    resolveId(id) {
      if (id === ANSI_ART_MODULE) return resolvedId;
    },
    async load(id) {
      if (id !== resolvedId) return;
      const image = await decodeAnsiArtSource();
      return [
        `export const ansiArt = ${JSON.stringify(renderAnsiArt(image))};`,
        `export const plainArt = ${JSON.stringify(renderPlainArt(image))};`,
      ].join("\n");
    },
  };
}

/** Virtual module with the slugs of the posts on Nostr, built by `linaPublishedSlugs()`. */
const PUBLISHED_SLUGS_MODULE = "virtual:lina-published-slugs";

/**
 * Builds the slugs of the posts that are on Nostr (`loadNostrPublishedSlugs` in
 * `src/lib/blog/published-articles-source.ts`) as the virtual module `virtual:lina-published-slugs`,
 * which exports `nostrPublishedSlugs`, a `Set`.
 *
 * The pages are prerendered in workerd, so the published record is read here, in Node, as the
 * text art is. It is read at the start of every build and of `astro dev`, whether or not a page
 * imports the module, so a published record that does not have the form of docs/publish-api.md
 * fails the build. The sample posts' record is read only when the sample posts are (`astro dev`,
 * or `astro build` with `LINA_DEV_PAGES=1`; `devPagesEnabled`).
 * @returns {import('vite').Plugin}
 */
function linaPublishedSlugs() {
  const resolvedId = `\0${PUBLISHED_SLUGS_MODULE}`;
  /** @type {import('vite').ResolvedConfig} */
  let config;
  /** @type {string[]} */
  let slugs = [];
  return {
    name: "lina-published-slugs",
    configResolved(resolved) {
      config = resolved;
    },
    resolveId(id) {
      if (id === PUBLISHED_SLUGS_MODULE) return resolvedId;
    },
    buildStart() {
      const dev = devPagesEnabled(
        config.isProduction ? "build" : "dev",
        process.env,
      );
      slugs = [...loadNostrPublishedSlugs(dev)];
    },
    load(id) {
      if (id !== resolvedId) return;
      return `export const nostrPublishedSlugs = new Set(${JSON.stringify(slugs)});`;
    },
  };
}

/** The command that reads this file, as far as the sample posts depend on it (`devPagesEnabled`). */
const COMMAND = process.argv.includes("dev") ? "dev" : "build";

/** Virtual module with what the stage of the top page needs from Node, built by `linaStage()`. */
const STAGE_MODULE = "virtual:lina-stage";

/** The files that the stage fetches: films, layered pictures and lettering (`src/stage/assets.ts`). */
const STAGE_FILES = new URL("./public/stage/", import.meta.url);

/**
 * Returns the version of the files under `public/stage/`: the first 8 hex digits of the SHA-1 of
 * their names and contents. It is the query of their URLs, so a browser fetches them again only
 * when one of them has changed.
 * @returns {string}
 */
function stageFilesVersion() {
  const hash = createHash("sha1");
  const files = readdirSync(STAGE_FILES, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".bin"))
    .map((file) => file.replaceAll("\\", "/"))
    .sort();
  for (const file of files) {
    hash
      .update(file)
      .update(readFileSync(new URL(encodeURI(file), STAGE_FILES)));
  }
  return hash.digest("hex").slice(0, 8);
}

const STAGE_VERSION = stageFilesVersion();

/**
 * The videos of the top page, the newest of the channel. They are read here and not in the page,
 * because the subset of the font below needs the characters of their titles. The page asks for the
 * videos that came out later when it is opened (`src/stage/ui/tv.ts`). Without the feed, the page is
 * built with the videos chosen by hand.
 */
const videos = topVideos(
  await fetchLatestVideos({ limit: SHOWN_VIDEOS }).then((result) => {
    if (result.ok) return result.videos;
    console.warn(`Newest videos: the YouTube feed failed (${result.reason}).`);
    return [];
  }),
);
/** Whether the video in the large window has a picture of its size. */
const largeThumbnail = await hasLargeThumbnail(videos[0].id);

/** The characters that the top page can show. */
const STAGE_GLYPHS = stageGlyphs([
  ...loadPostTexts(devPagesEnabled(COMMAND, process.env)),
  ...videos.map((video) => video.title),
]);

/** The characters of the headings of the blog and of `src/pages/404.astro`. */
const HEADING_GLYPHS = glyphsOf([
  ...loadHeadingTexts(devPagesEnabled(COMMAND, process.env)),
  ui.ja["notFound.message"],
]);

/**
 * Serves the virtual module `virtual:lina-stage` (`src/types/lina-stage.d.ts`): the version of the
 * files of the stage, and the characters and the videos of the top page.
 * @returns {import('vite').Plugin}
 */
function linaStage() {
  const resolvedId = `\0${STAGE_MODULE}`;
  return {
    name: "lina-stage",
    resolveId(id) {
      if (id === STAGE_MODULE) return resolvedId;
    },
    load(id) {
      if (id !== resolvedId) return;
      return [
        `export const stageVersion = ${JSON.stringify(STAGE_VERSION)};`,
        `export const glyphs = ${JSON.stringify(STAGE_GLYPHS.join(""))};`,
        `export const videos = ${JSON.stringify(videos)};`,
        `export const largeThumbnail = ${largeThumbnail};`,
      ].join("\n");
    },
  };
}

/** Returns the hash of an inline script for the Content Security Policy. @param {string} source */
const inlineHash = (source) =>
  /** @type {`sha256-${string}`} */ (
    `sha256-${createHash("sha256").update(source).digest("base64")}`
  );

/**
 * Writes the OGP images to `og/` in the build output when the build is done.
 *
 * The images are drawn here, in Node, because sharp cannot be loaded in workerd, where the pages
 * are prerendered. `astro:content` cannot be imported in this file, so the endpoint
 * `src/pages/og/images.json.ts`, which is prerendered with the pages, lists the images
 * (`ogImagePages` in `src/lib/og/og-pages.ts`) in `og/images.json` there. This hook draws each
 * image of the list with the fonts of `loadOgFonts`, writes it to its path in the build output and
 * deletes the list, so Workers Static Assets does not serve it. A missing list, or a font that
 * cannot be downloaded, fails the build.
 * @returns {import('astro').AstroIntegration}
 */
function ogImages() {
  return {
    name: "og-images",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const list = fileURLToPath(new URL(`.${OG_IMAGES_LIST_PATH}`, dir));
        /** @type {import('./src/lib/og/og-pages.ts').OgImagePage[]} */
        const pages = JSON.parse(await readFile(list, "utf8"));
        const fonts = await loadOgFonts();
        for (const { path, input } of pages) {
          const file = fileURLToPath(new URL(`.${path}`, dir));
          await mkdir(dirname(file), { recursive: true });
          await writeFile(file, await renderOgImage(input, fonts));
        }
        await rm(list);
        logger.info(`Wrote ${pages.length} OGP images.`);
      },
    },
  };
}

/** Origin of the site, which `site` below and the links of the articles are checked against. */
const SITE = "https://ikili.pro";

// https://astro.build/config
export default defineConfig({
  // Origin of absolute URLs, such as the links in /llms.txt and /rss.xml, the sitemap, the
  // Sitemap line of /robots.txt and the canonical and hreflang links in the `<head>` of every page.
  site: SITE,
  markdown: {
    // Sätteri is Astro's default processor. It is set explicitly to add the plugins in
    // src/markdown/.
    processor: satteri({
      features: MARKDOWN_FEATURES,
      mdastPlugins: [codeFilename],
      hastPlugins: [
        tableAlignToClass,
        taskItemLabel,
        tableScroll,
        youtubeEmbed,
        externalLinks(new URL(SITE)),
        highlightCodeBlocks,
      ],
    }),
    // Code blocks are highlighted by highlightCodeBlocks (src/markdown/highlight.ts). Astro's own
    // Shiki would run before it and add inline styles.
    syntaxHighlight: false,
  },
  output: "server",
  adapter: cloudflare({
    // The default `cloudflare-binding` uses Cloudflare Images, which can incur charges.
    imageService: "compile",
  }),
  integrations: [
    prerenderByDefault(),
    devPages(),
    // `@astrojs/sitemap` writes /sitemap-index.xml at build time, linking each page to the same
    // page in the other locales; `src/lib/sitemap.ts` filters the pages and adds `x-default`.
    sitemap({
      filter: isSitemapPage,
      serialize: withXDefault,
      i18n: {
        defaultLocale: DEFAULT_LOCALE,
        locales: Object.fromEntries(LOCALES.map((locale) => [locale, locale])),
      },
    }),
    ogImages(),
  ],
  vite: { plugins: [linaAnsiArt(), linaPublishedSlugs(), linaStage()] },
  // Astro writes each page's Content Security Policy into a <meta> at the end of <head>, with the
  // hashes of the scripts and styles it bundles and `font-src 'self'`. The boot script of the stage
  // is rendered with `is:inline`, which Astro does not hash, so its hash is computed from the same
  // text. No `style` attribute is allowed. `frame-ancestors` has no effect in a <meta> and is sent as a
  // header by `public/_headers` and `src/lib/server/api.ts`.
  security: {
    csp: {
      directives: [
        // This site, article images and YouTube thumbnails. The images of an article have absolute
        // URLs, so they need the host itself where the build is served from another one.
        "img-src 'self' https://ikili.pro https://i.ytimg.com",
        // The players of article videos.
        "frame-src https://www.youtube-nocookie.com",
      ],
      scriptDirective: {
        hashes: [inlineHash(stageBootScript(STAGE_VERSION))],
      },
    },
  },
  // Sessions are not used; this also keeps the adapter from provisioning a KV namespace.
  session: false,
  // Every locale, including the default, has a URL prefix (`/ja/`, `/en/`). Pages outside
  // `src/pages/[lang]/`, such as `/blog/`, have none; see the i18n() note in `src/fetch.ts`.
  i18n: {
    locales: [...LOCALES],
    defaultLocale: DEFAULT_LOCALE,
    routing: { prefixDefaultLocale: true },
  },
  // Fonts are downloaded from Google Fonts during `astro build` and served from /_astro/fonts/, so
  // pages never request a font CDN. Google splits the Japanese glyphs of Zen Kaku Gothic New into 120
  // chunks, whose rules alone would be 90KB in every page for one weight, so it is ordered with only
  // the characters that are shown, as one file for each weight: `--font-stage` for the top page
  // (`stageGlyphs`) and `--font-heading` for the headings of the other pages, whose text is drawn
  // with the fonts of the reader's device. Google serves JetBrains Mono as one variable file for
  // every weight, so it is loaded as the range 400-800. Its variable is `--font-mono-latin`:
  // `src/styles/global.css` adds the Japanese font of the device to it as `--font-mono`.
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Zen Kaku Gothic New",
      cssVariable: "--font-stage",
      weights: [500, 700, 900],
      styles: ["normal"],
      display: "swap",
      fallbacks: ["Hiragino Sans", "Noto Sans JP", "sans-serif"],
      optimizedFallbacks: false,
      options: {
        experimental: { glyphs: STAGE_GLYPHS },
      },
    },
    {
      provider: fontProviders.google(),
      name: "Zen Kaku Gothic New",
      cssVariable: "--font-heading",
      weights: [900],
      styles: ["normal"],
      display: "swap",
      fallbacks: [
        "Hiragino Sans",
        "Noto Sans JP",
        "Noto Sans CJK JP",
        "BIZ UDPGothic",
        "sans-serif",
      ],
      // The generated size-adjust is measured on Latin glyphs and does not fit full-width ones.
      optimizedFallbacks: false,
      options: {
        experimental: { glyphs: HEADING_GLYPHS },
      },
    },
    {
      provider: fontProviders.google(),
      name: "JetBrains Mono",
      cssVariable: "--font-mono-latin",
      weights: ["400 800"],
      styles: ["normal"],
      subsets: ["latin"],
      display: "swap",
      fallbacks: ["ui-monospace"],
    },
  ],
});
