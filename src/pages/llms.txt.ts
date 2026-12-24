import type { APIRoute } from "astro";
import { buildLlmsTxt } from "../lib/llms";

/**
 * `/llms.txt`. Prerendered like the pages, so `astro build` writes it to the build output and
 * Workers Static Assets serves it as `text/plain` without starting the Worker.
 */
export const GET: APIRoute = ({ site }) => new Response(buildLlmsTxt(site));
