# CI とデプロイ

サイトは https://ikili.pro に、書く画面は https://edit.ikili.pro に出ている（2026-12-26 に公開）。
ドメインは、それぞれの `cloudflare.config.ts` の `domains` に書いてあり、`cf deploy` がつなぐ。

**`main` に push すると、本番にデプロイされる。**
止めるときは、`scripts/articles-repo/publish.yml` の `deploy` を `false` にして、`scripts/articles-repo/setup.sh` で記事のリポジトリに置き直す。
ワークフローは、build までで止まるようになる。
鍵の一覧と、記事のリポジトリの準備は [articles.md](articles.md#準備) にある。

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

## 手元からデプロイする

ふだんはワークフローに任せ、ワークフローが使えないときだけ行う。
`bunx cf auth login` でログインしてから、次を実行する。

```sh
bun run build && bunx cf deploy --prebuilt
bun run build:write && (cd workers/write && bunx cf deploy --prebuilt)
```

- `LINA_DEV_PAGES=1` を付けて build したものは出さない。見本のページが公開される
- 記事は、build の前に取り込んだものだけが出る（[articles.md](articles.md)）。取り込まずにデプロイすると、公開中の記事がサイトから消える

## Cloudflare の設定

Cloudflare は、Worker の手前で AI のクローラーを止めたり、`/robots.txt` を書き換えたりすることがある。
`ikili.pro` のゾーンでは、1 と 2 を切ってある（2026-12-26）。
今の設定は `bunx cf bot-management get -z ikili.pro` で見られる。
クローラーが止められたり、`robots.txt` が変わったりしたときは、ダッシュボードで次のものを確かめる。

1. Security > Settings を「Bot traffic」で絞り込み、「Set your preference to block training in robots.txt」を切る（[managed robots.txt](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/)）
2. 同じ画面の「Configure AI bot policies」で、全部の種類を許す。前からある「Block AI bots」がまだ出ていれば、それも切る（[Block AI bots](https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/)）
3. AI Crawl Control で、Block になっているクローラーを全部 Allow にする（[Manage AI crawlers](https://developers.cloudflare.com/ai-crawl-control/features/manage-ai-crawlers/)）
4. `curl -fsS https://ikili.pro/robots.txt` の出力が、build の出力の `robots.txt` と同じであることを確かめる

### アクセス解析

ページのビュー、参照元、国などは、[Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/) で数える（2026-12-29 から）。
数字は、Cloudflare のダッシュボードの Web Analytics で見る。

- 計測のスクリプトは、自動セットアップの設定により、Cloudflare がページを返すときに差し込む。build の出力には無いので、手元では動かない
- サイトの CSP は、`static.cloudflareinsights.com` のスクリプトを許している（[site.md](site.md#content-security-policy)）。これを外すと、ブラウザーがスクリプトを止め、何も数えなくなる
- `Cache-Control` に `no-transform` を付けたページには、スクリプトが入らない
- 書く画面（`edit.ikili.pro`）の CSP では許さない。GitHub のトークンを持つページで、外のスクリプトを動かさないためである

### 連打を止めるルール

Workers の無料プランは、Worker が動く回数が 1 日 10 万回までで、超えると `/` と `/api/*` がエラーになる。
1 つの相手が使い切れないように、ゾーンの Rate limiting のルール（`worker_routes`）が、`/`、`/still`、`/api/*` へのリクエストを、IP アドレスごとに 10 秒で 15 回までに抑える。
超えると、10 秒のあいだ 429 を返す。
静的なファイルは Worker を動かさないので、数えない。

- 無料プランで置けるルールは 1 つで、条件に使えるのはパスだけである。そのため `edit.ikili.pro` の `/` も数える
- 多くの相手から同時に来る攻撃は、このルールでは止まらない
- 今のルールは `bunx cf rulesets entrypoint get http_ratelimit -z ikili.pro` で見られる

### http から https への転送

`http://ikili.pro` を開いたブラウザーは、ゾーンの転送ルール（Redirect Rules の `browsers_to_https`）が `https` に移す。
`User-Agent` が `Mozilla/` で始まるものだけを移し、curl などの端末のクライアントは `http` のまま返す。
`curl ikili.pro` は `http` で要求し、転送を追わないためである。
同じ理由で、ゾーン全体を移す「Always Use HTTPS」は切ってある。
今のルールは `bunx cf rulesets entrypoint get http_request_dynamic_redirect -z ikili.pro` で見られる。
