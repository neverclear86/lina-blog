# The writing page

https://write.ikili.pro is the page that articles are written with, on the phone and on the PC. It is in `workers/write/`.

It has no code on a server. The browser keeps the articles in IndexedDB and exchanges them with the private repository through the API of GitHub, with a fine-grained token that is pasted into the page once per device. It is on an origin of its own so that nothing on ikili.pro can read the token.

What a published article is, and the tokens, are in [articles.md](articles.md) (in Japanese).

## How it behaves

- **Without a network** it opens and saves, and it syncs when the network is back. A service worker keeps its files.
- **Drafts are committed by themselves**, with `[skip ci]`. A published article is committed only by its buttons, which start the workflow.
- **Two devices may edit the same article.** The fields and lines are merged, and a clash makes a copy.
- **The text is always the Markdown itself.** Its marks are hidden until the cursor comes to them (`src/editor/looks.ts`), and nothing in the text is drawn as HTML.
- **An open page is not replaced by a new version.** Before a button takes effect, the page compares its version with `/version.json` and loads the newest one, because it has to check an article with the same code as `scripts/import/`.

## Where things are

The paths are under `workers/write/`.

| Path | Holds |
| :-- | :-- |
| `src/desk.ts` | Connects `src/ui/` to `src/sync/` |
| `src/sync/` | The rules: the articles on the device, their sync with GitHub, and the publish buttons |
| `src/ui/` | The list, the article, its settings and the dialogs |
| `src/editor/` | The CodeMirror editor. `src/editor/markdown.ts` loads only the Markdown of CodeMirror, because its HTML, CSS and JavaScript parsers were a fifth of the page |
| `src/photo/` | Shrinks a photo and drops its EXIF before it is added. An animated one stays as it is |
| `src/shell/` | The service worker, the version of the page, and the photos that Android shares with it |
| `build/` | The Vite plugin that gives a build its version and tells the service worker which files to keep |

The functions of `src/sync/` know nothing of the DOM. They get GitHub, the storage, the screen and the clock from outside (`src/sync/ports.ts`), so that the tests can run them with stand-ins.

## Trying it

`bun run dev:write` starts it at `localhost:8788`. It asks for a token there too. Use one for a repository that you can throw away, never for the repository of the articles. **The page suggests that one** (`src/key.ts`), so open 「別のリポジトリにつなぐ」 in the dialog and write the name of yours.

## The random test of the sync

`src/sync/random.test.ts` runs the real code with stand-ins (`src/sync/fake-world.ts`): devices with several pages, a clone that pushes, requests that fail or arrive late, and pages that die at any step. It checks that no text is lost, and that nothing is published or withdrawn without the button.

`bun run test` tells only a few stories. After a change to the sync, tell many, with other seeds:

```sh
SYNC_SEED=1000000 SYNC_RUNS=5000 bunx vitest run workers/write/src/sync/random.test.ts
```

A story that fails is printed with its seed. `SYNC_SEED=<seed> SYNC_RUNS=1` tells it again.

A new rule of the sync needs a check in this test too.
