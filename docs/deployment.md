# CI and deployment

**Nothing has been deployed yet.** The workflow stops after the build until `deploy` in `scripts/articles-repo/publish.yml` is `true` and `scripts/articles-repo/setup.sh` has put that file into the repository of the articles again. [articles.md](articles.md) (in Japanese) lists the secrets and says how to prepare the repository of the articles, and issue #60 lists what is left before the site opens.

## Workflows

| Workflow | Runs on | Does |
| :-- | :-- | :-- |
| `.github/workflows/ci.yml` | Every pull request | The first four rows of the table in [testing.md](testing.md) |
| `.github/workflows/lighthouse.yml` | Every pull request | Builds with `LINA_DEV_PAGES=1`, measures with Lighthouse, and writes the scores to the job summary |
| `.github/workflows/deploy.yml` | A call from the repository of the articles | Builds and deploys the site and the writing page, and sends the articles to Nostr and Zenn |
| `.github/workflows/start-publish.yml` | Every push to `main` | Starts the workflow of the repository of the articles, so that a change of the site is deployed too. Without the secret `ARTICLES_ACTIONS_TOKEN` it starts nothing |

They use the Bun and Node.js of `flake.nix`.

## A deploy

`deploy.yml` is called by the workflow of the private repository (`scripts/articles-repo/publish.yml`), so its log and its secrets stay there. It takes these steps:

1. Import the published articles: `bun run import:articles --from <clone>`.
2. Check what would be withdrawn: `bun run deliver check --history <clone> --known <file>`. It writes the slugs in the history of the articles to `<file>` and fails when Nostr or Zenn would lose an article that was never in it. It sends nothing.
3. Remove the clone, so that no draft gets into the build, and build the site and the writing page.
4. Deploy both with `cf deploy --prebuilt`, the writing page first.
5. Send the articles: `bun run deliver run --known <file>`. It makes Nostr and zenn-contents hold the articles of `src/content/blog/`.

It writes the results as three commit statuses, `site`, `nostr` and `zenn`. A running deploy always finishes. If several are queued meanwhile, only the latest waiting one is kept.

`deliver` reads its keys from `NOSTR_BUNKER_URL`, `NOSTR_CLIENT_KEY` and `ZENN_GITHUB_TOKEN`. It leaves out Zenn without its key, and Nostr without both of its keys; with only one of the two it fails. `NOSTR_INDEX_RELAYS` replaces the relays on which it looks for the relay list of the author. The result is JSON on stdout.

## Trying a build

`bun run preview:worker` builds the site and serves it with `astro preview` at `localhost:4321`: the static files and the Worker, as they are deployed. `bun preview` serves the last build without building again.

## Settings of Cloudflare

Cloudflare can block AI crawlers in front of the Worker and rewrite `/robots.txt`. Before the site opens, open the zone `ikili.pro` in the dashboard and turn these off:

1. Security > Settings, filtered by "Bot traffic": turn off "Set your preference to block training in robots.txt" ([managed robots.txt](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/)).
2. On the same page, allow every category in "Configure AI bot policies", and turn off the older "Block AI bots" if it is still shown ([Block AI bots](https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/)).
3. In AI Crawl Control, set the action of every crawler that shows Block to Allow ([Manage AI crawlers](https://developers.cloudflare.com/ai-crawl-control/features/manage-ai-crawlers/)).
4. Check that `curl -fsS https://ikili.pro/robots.txt` prints the same text as `robots.txt` in the build output.
