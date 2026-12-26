import { shows } from "virtual:lina-curl-show";
import type { APIRoute, GetStaticPaths } from "astro";
import { packShow } from "../../../lib/curl-show/pack";

export const getStaticPaths = (() =>
  Object.keys(shows).map((name) => ({
    params: { name },
  }))) satisfies GetStaticPaths;

/**
 * `/ansi/show/<locale>-<tier>.bin`: a show for the terminal, in the format of `packShow`. The Worker
 * reads it to answer curl at `/`. Prerendered like the pages, so `astro build` writes it to the
 * build output.
 */
export const GET: APIRoute = ({ params }) =>
  new Response(packShow(shows[params.name ?? ""]));
