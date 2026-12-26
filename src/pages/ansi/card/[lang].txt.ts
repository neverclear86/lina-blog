import { cards } from "virtual:lina-curl-show";
import type { APIRoute, GetStaticPaths } from "astro";
import { LOCALES, type Locale } from "../../../i18n/locales";

export const getStaticPaths = (() =>
  LOCALES.map((lang) => ({ params: { lang } }))) satisfies GetStaticPaths;

/**
 * `/ansi/card/ja.txt` and `/ansi/card/en.txt`: the last picture of the show as 20 lines with 24-bit
 * color, which the Worker returns at `/still`. Prerendered to the build output.
 */
export const GET: APIRoute = ({ params }) =>
  new Response(cards[params.lang as Locale]);
