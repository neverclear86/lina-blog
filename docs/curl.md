# The answer to curl

`curl ikili.pro` plays a show of about five seconds in the terminal. The name logo is typed and shatters, the camera flies through the mouth of the face mark, the card of Lina lands line by line, and a draw decides between R (80%), SR (19.5%) and SSR (0.5%). It ends as a card that stays on the screen.

## Who gets what

| Client | `/` | `/still` |
| :-- | :-- | :-- |
| curl | The show | The card |
| Wget, HTTPie and xh | The card | The card |
| Browsers | A redirect to the top page | The same |

Only curl writes an answer to the terminal as it arrives. Wget saves it to a file, and HTTPie and xh print it when it is complete. `/still` is for those who do not want movement, and for a file or a pager.

The language follows `Accept-Language`, as for browsers: `curl -H 'Accept-Language: en' ikili.pro`.

When a file is missing, the next one takes its place: the show, the card, the text version `/text/<locale>.txt`, and at last a short notice with the URL of the top page and the status 503.

## How it works

Nothing runs on the side of the visitor. The answer is a list of escape sequences with a pause after each.

1. `astro build` draws every outcome in every language, in the plugin `linaCurlShow()` of `astro.config.mjs`. It runs in Node, because sharp cannot be loaded in workerd. The endpoints in `src/pages/ansi/` write the results to `/ansi/show/<locale>-<tier>.bin` (the format is in `src/lib/curl-show/pack.ts`) and `/ansi/card/<locale>.txt`.
2. The route of `/` in `src/lib/server/api.ts` draws an outcome (`src/lib/curl-show/tiers.ts`), reads its file through the `ASSETS` binding and sends it on time (`src/lib/curl-show/play.ts`).

## What to keep when it changes

The unit tests check all of these.

- **At most 50 sends.** The free plan of Workers allows 10 ms of CPU time for a request, and the number of sends is what uses it.
- **No more than three flashes in a second**, counted as WCAG 2.3.1 does.
- **After every send, the terminal wraps lines and shows the cursor again**, so that Ctrl+C leaves it usable. The exception is two moments, about 0.2 seconds together, in which the whole terminal is reversed. Ctrl+C then leaves it reversed until `reset`.
- **80 columns and 20 rows.** A terminal needs 21 rows.

The CPU time was measured on Cloudflare on 2026-12-26, with about 50 requests for each show:

| Show | Median | Most |
| :-- | --: | --: |
| R, 49 sends | 6 ms | 12 ms |
| SSR, 49 sends | 8 ms | 14 ms |
| An earlier version, 205 sends | 16 ms | Over the limit every time |

8 of the requests for the current shows went over 10 ms, and all of them were sent to the end. Cloudflare lets a Worker go over the limit now and then but ends it when that happens all the time, so there is no room for more sends.

## License of the letters

The outlines in `src/assets/curl-show/ssr.svg` are the letters S and R of Noto Sans CJK JP Black, which is under the SIL Open Font License 1.1. They are not covered by the MIT License of the code.
