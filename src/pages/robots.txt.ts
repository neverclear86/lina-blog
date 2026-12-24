import type { APIRoute } from "astro";
import { buildRobotsTxt } from "../lib/sitemap";

/**
 * `/robots.txt`. Prerendered like the pages, so `astro build` writes it to the build output and
 * Workers Static Assets serves it as `text/plain` without starting the Worker.
 */
export const GET: APIRoute = ({ site }) => new Response(buildRobotsTxt(site));
