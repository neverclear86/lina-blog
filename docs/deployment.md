# CI とデプロイ

**まだ一度もデプロイしていない。**
`scripts/articles-repo/publish.yml` の `deploy` を `true` にして、`scripts/articles-repo/setup.sh` で記事のリポジトリに置き直すまで、ワークフローは build までで止まる。
鍵の一覧と、記事のリポジトリの準備は [articles.md](articles.md#準備) に、公開までに残っていることは issue #60 にある。

## ワークフロー

| ワークフロー | 動くとき | すること |
| :-- | :-- | :-- |
| `.github/workflows/ci.yml` | PR ごと | [testing.md](testing.md) の表の上の 4 行 |
| `.github/workflows/lighthouse.yml` | PR ごと | `LINA_DEV_PAGES=1` で build して Lighthouse で測り、点数をジョブの記録と要約に書く |
| `.github/workflows/deploy.yml` | 記事のリポジトリから呼ばれたとき | サイトと書く画面を build してデプロイし、記事を Nostr と Zenn に送る |
| `.github/workflows/start-publish.yml` | `main` に push したとき | 記事のリポジトリのワークフローを起動する。サイトの変更も、これでデプロイされる。`ARTICLES_ACTIONS_TOKEN` が無ければ、何も起動しない |

どれも、`flake.nix` の Bun と Node.js を使う。

## デプロイの手順

`deploy.yml` は、非公開リポジトリのワークフロー（`scripts/articles-repo/publish.yml`）から呼ばれる。
記録と鍵が、公開のリポジトリに出ないようにするためである。
次の順に進む。

1. 公開中の記事を取り込む（`bun run import:articles --from <clone>`）
2. 取り下げになるものを確かめる（`bun run deliver check --history <clone> --known <file>`）。記事の履歴にある slug を `<file>` に書き、履歴に一度も無い記事が Nostr か Zenn から消えることになるときは失敗する。何も送らない
3. 下書きが build に混ざらないように clone を消し、サイトと書く画面を build する
4. 書く画面、サイトの順に、`cf deploy --prebuilt` でデプロイする
5. 記事を送る（`bun run deliver run --known <file>`）。Nostr と zenn-contents を、`src/content/blog/` の記事に揃える

結果は、`site`、`nostr`、`zenn` の 3 つのコミットステータスに書く。
動いているデプロイは、最後まで続ける。
その間にいくつも頼まれたときは、いちばん新しいものだけを残す。

`deliver` は、`NOSTR_BUNKER_URL`、`NOSTR_CLIENT_KEY`、`ZENN_GITHUB_TOKEN` から鍵を読む。
Zenn は鍵が無ければ、Nostr は 2 つの鍵が両方とも無ければ飛ばす。
Nostr の鍵が片方だけのときは失敗する。
作者のリレーの一覧を探すリレーは、`NOSTR_INDEX_RELAYS` で替えられる。
結果は、標準出力に JSON で出る。

## build を手元で試す

`bun run preview:worker` は、サイトを build して、`astro preview` で `localhost:4321` に出す。
静的なファイルも Worker も、デプロイしたときと同じものが動く。
`bun preview` は、build し直さずに、最後に build したものを出す。

## Cloudflare の設定

Cloudflare は、Worker の手前で AI のクローラーを止めたり、`/robots.txt` を書き換えたりすることがある。
サイトを公開する前に、ダッシュボードで `ikili.pro` のゾーンを開き、次のものを切る。

1. Security > Settings を「Bot traffic」で絞り込み、「Set your preference to block training in robots.txt」を切る（[managed robots.txt](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/)）
2. 同じ画面の「Configure AI bot policies」で、全部の種類を許す。前からある「Block AI bots」がまだ出ていれば、それも切る（[Block AI bots](https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/)）
3. AI Crawl Control で、Block になっているクローラーを全部 Allow にする（[Manage AI crawlers](https://developers.cloudflare.com/ai-crawl-control/features/manage-ai-crawlers/)）
4. `curl -fsS https://ikili.pro/robots.txt` の出力が、build の出力の `robots.txt` と同じであることを確かめる
