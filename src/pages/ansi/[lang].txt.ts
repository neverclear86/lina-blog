import { getCollection } from "astro:content";
import { ansiArt } from "virtual:lina-ansi-art";
import type { APIRoute, GetStaticPaths } from "astro";
import { LOCALES, type Locale } from "../../i18n/locales";
import { buildTextCard } from "../../lib/text-card";

export const getStaticPaths = (() =>
  LOCALES.map((lang) => ({ params: { lang } }))) satisfies GetStaticPaths;

/**
 * `/ansi/ja.txt` and `/ansi/en.txt`, the card that `/` shows curl and other command-line clients.
 * Prerendered like the pages. The locale comes from `params`, as in `src/pages/text/[lang].txt.ts`.
 */
export const GET: APIRoute = async ({ params, site }) =>
  new Response(
    buildTextCard(
      params.lang as Locale,
      await getCollection("blog"),
      site,
      ansiArt,
    ),
  );
