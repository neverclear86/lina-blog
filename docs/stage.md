# The stage

The top page (`/ja/`, `/en/`) is a stage that fills the window. Tsukusu Lina stands on it, Tsukusu Mia in `#mia`, and both of them in `#contact`. Each section (`#hero`, `#about`, `#blog`, `#watch`, `#mia` and `#contact`) has a pose of its own, and the camera moves from one to the next.

The people are not 3D models in the browser. They are pictures made beforehand, which the script fetches from `public/stage/` and puts into a set that it draws with WebGL2, without a library.

## Where things are

| Path | Holds |
| :-- | :-- |
| `src/components/home/` | The HTML: the bar, the six sections, the canvas, the controls and Mia's window |
| `src/layouts/StageLayout.astro` | The layout of the page |
| `src/i18n/ui.ts` | The texts |
| `src/stage/lines-ja.ts`, `src/stage/lines-en.ts` | What Lina and Mia say |
| `src/stage/boot.ts` | The inline script in the `<head>`. It chooses the versions of the files and asks for the first ones |
| `src/stage/index.ts` | The script of the page, which starts everything else |
| `src/stage/director.ts` | Which film or picture is shown when, also while the reader keeps scrolling |
| `src/stage/blend.ts` | What is between two views: the cameras, the looks and the lettering |
| `src/stage/shots.ts` | The pose and the framing of each section |
| `src/stage/life.ts` | How the people breathe, blink, look around and move their lips |
| `src/stage/gl/` | The drawing: the set, the films, the layered pictures, the shadow and the lettering |
| `src/stage/ui/` | What the reader operates: the sections, the person, Mia's window, the prompt after the logo and the list of videos |
| `src/stage/stage.css`, `src/stage/css/` | The CSS (see [CSS](#css)) |

## The pictures

| Path in `public/stage/` | Holds |
| :-- | :-- |
| `films/` | Films, with the opacity beside the color: the opening, the way from one section to the next, such as `hero_about.bin`, and one lap around the person in each section, such as `turn_hero.bin` |
| `rigs/` | Layered pictures of the person in each section, and of Mia in her window. The layers bend, so that the person breathes, blinks and looks around while the section is open |
| `type.bin` | The outlines of the lettering on the walls. `src/stage/gl/type-index.json` says where each one is in it, so the two change together |

`@2` and `@3` in a name are finer versions of the same file. `src/stage/boot.ts` chooses between them by the screen, the machine and the connection.

**These files are not edited here.** They are made with a private tool outside this repository, like the still pictures in `src/stage/stills/` and the font in `src/stage/fonts/`. To change one, replace it with a new output of that tool. The 3D models are not in this repository, and they must never be added to it.

## Without the stage

The still pictures stand in for the stage in a browser without WebGL2, without JavaScript, and on a machine that would render it in software. They are also shown when the stage has not started after 1.5 seconds, until it has. The text is the same in every case.

## CSS

`src/stage/stage.css` puts the files of `src/stage/css/` together. **Their order matters:** the rules for other screens and for the settings of the reader come after the ones that they change. The colors of the CSS come from `src/styles/tokens.css`, as on every page. Those that WebGL draws are written in `src/stage/gl/stage.ts` and `src/stage/shots.ts`, and no test compares them.

The stage sizes everything in `rem` and `em` and has its breakpoints in `em`, so that the page follows the text size that the reader has set. It stops its movement in its own way, under `prefers-reduced-motion: reduce` and with a button on the page.

The tests of the breakpoints, the page width, `--header-h` and `--ease-out`, and `transition: none` therefore leave out `src/stage/` (`src/test/stage.ts`). The other tests of the CSS cover it.

## Fonts

**`--font-stage`** is one file for each weight, with only the characters that the page can show. The `@font-face` rules of the whole font would be 270KB in every page, too much for a page that has to be on screen before its films. `stageGlyphs()` in `src/stage/glyphs.ts` collects the characters for the build: the texts of the page, what Lina and Mia say, the titles of the videos, and the titles and descriptions of the newest posts. A character that is missing there is drawn with a font of the reader's system, so **a new kind of text on the page has to be added to it**.

**`src/stage/fonts/stage-title.woff2`** is for the large headings: Zen Kaku Gothic New 900 with less space around kana and punctuation, and only the characters of the headings. Any other character in a heading is drawn with `--font-stage`. Its `@font-face` rule is in `src/stage/css/base.css`.

## Newest videos

The page shows the four newest videos of the channel. They are in it twice over:

1. `astro build` reads the RSS feed of YouTube and writes the videos into the page. When the feed cannot be read, it writes the ones chosen by hand in `src/lib/youtube/featured-videos.ts`.
2. When the page is opened, it asks `GET /api/videos` and replaces them with those that the channel has now (`src/stage/ui/tv.ts`), so a new video needs no deploy. The page cannot read the feed itself, because YouTube does not allow the pages of other sites to.

| Status | Body | When |
| :-- | :-- | :-- |
| 200 | `{"videos":[…],"large":true,"fonts":[…]}` | The videos (`NewestVideos` in `src/lib/youtube/newest-videos.ts`) |
| 503 | `{"ok":false,"error":"unavailable"}` | The feed could not be read. The page keeps the videos of the build |

Each data center of Cloudflare keeps the answer for five minutes and a browser for one. The feed also lists Shorts. `fonts` holds the characters of the titles that `--font-stage` does not have, for each weight, as a small font from Google Fonts.

Workers Caching (`cache` in `cloudflare.config.ts`) is not used for this. It would also bill the requests for static files, which are free without it.

## Tests

- `src/stage/director.test.ts` runs the director in Node with a stand-in for the browser (`src/test/fake-browser.ts`) and the real files of `public/stage/`. It fails when the director would freeze the page or stop in the wrong section.
- `src/stage/contracts.test.ts` checks the names that the components, the scripts and the inline script share only in writing, such as the ids of the sections.
