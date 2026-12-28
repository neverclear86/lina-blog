# サイトのしくみ

[ikili.pro](https://ikili.pro) のページの作り方と配り方を説明する。
見た目は [css.md](css.md)、トップページは [stage.md](stage.md) にある。

## リクエストに答えるもの

ページは全部、build のときにファイルにする。
そのため、ほとんどのリクエストにはファイルをそのまま返し、Worker は起動しない。

| リクエスト | 答えるもの |
| :-- | :-- |
| `/`、`/still`、`/api/*` | Worker（`cloudflare.config.ts` の `assets.runWorkerFirst`） |
| ファイルのある、ほかのパス | Workers Static Assets |
| ファイルの無いパスへの `GET` | Workers Static Assets が、`/404.html`（`src/pages/404.astro`）を状態 404 で返す（`assets.notFoundHandling`） |

Hono のアプリは 2 つあり、どちらも `src/lib/server/api.ts` の経路を持つ。

- `src/worker.ts` は、build した Worker の入口である。この経路のほかには何も持たない
- `src/fetch.ts` は、この経路の後ろに Astro の処理をつなぐ。ページを作る必要のある `astro dev` と、build 中のページの生成で使う。Astro はリクエストだけを渡して呼ぶので、バインディングとシークレット（`cloudflare:workers` の `env`）は、このファイルが経路に渡す

デプロイした後のページはファイルなので、`src/worker.ts` に Astro は要らない。
Astro を入れると、Worker は 3 倍の大きさになり、読み込みに 9 倍の時間がかかった（2026-12-26 に Node で測定）。
ここから、次の 2 つが決まる。

- **`prerender = false` のページは作れない。** Worker がそのページを作れないので、`astro.config.mjs` の `prerenderPages()` が build を失敗させる
- **`src/pages/` に `/` のページは無い。** `/` には Worker の経路が答える

## Worker の経路

| 経路 | 返すもの |
| :-- | :-- |
| ブラウザーからの `/` と `/still` | リダイレクト。`Accept-Language` が日本語より英語を優先していれば `/en/` へ、そうでなければ `/ja/` へ送る |
| コマンドラインの道具からの `/` と `/still` | 端末用の絵（[curl.md](curl.md)） |
| `/api/videos` | トップページに出す新しい動画（[stage.md](stage.md#新しい動画)） |
| `/api/health` | `{"ok":true}` |
| Worker に届いた、ほかのリクエスト（`/api/nope` や、`/` への `POST` など） | 404 のページ。`ASSETS` バインディングから読む |

`/` と `/still` の返事は、`User-Agent`（`src/lib/server/user-agent.ts`）と `Accept-Language` で変わる。
そのため、`Vary` にこの 2 つを付ける。

### セキュリティのヘッダー

静的なファイルのヘッダーは、`public/_headers` の `/*` の規則で付ける。
この規則は Worker の返事には効かないので、`src/lib/server/api.ts` が Hono の `secureHeaders()` で同じ値を付ける。
2 つの値が揃っていることは、`src/lib/server/api.test.ts` が確かめる。
`Cross-Origin-Opener-Policy` など、`secureHeaders()` が付けるほかのヘッダーは、Hono の既定値のままにしている。

## 言語

どの言語にもあるページは `src/pages/[lang]/` に置き、`src/i18n/locales.ts` の言語ごとに 1 つずつ作る（`/ja/`、`/en/`）。
文言は `src/i18n/ui.ts` から取る。
今あるのはトップページだけで、上のバーからもう一方の言語へ移れる。

ブログは日本語だけである。
言語の接頭辞を付けずに、`/blog/` の下に置く。

どのページにも、canonical と hreflang のリンクを絶対 URL で付ける（`src/i18n/paths.ts`）。
`[lang]/` のページは、各言語の自分と、`x-default` の `/` を並べる。
接頭辞の無いページは、日本語の自分だけを載せる。

`astro build` は、Astro の `i18n()` を呼んでいないと警告する。
`i18n()` は `src/fetch.ts` にあるが、そこまで処理が届かない。
接頭辞の無いパスに 404 を返してしまうため、わざと届かないようにしている。

## ブログ

記事は `src/content/blog/` の Markdown ファイルである。
`bun run import:articles` が、記事の非公開リポジトリから取り込んで書く。Git は、このディレクトリを無視する。
記事の書き方と公開のしかたは [articles.md](articles.md) にある。

- **種類**：技術と日記の 2 つだけで、`/blog/tags/tech/` と `/blog/tags/diary/` のページを持つ。記事が 1 つも無くてもページは作る
- **シリーズとタグ**：記事はシリーズに入れられ、`#Minecraft` のような自由な言葉のタグも付けられる。`src/lib/blog/post-groups.ts` が、`/blog/series/<slug>/` と `/blog/topics/<slug>/` のページを記事から作り、シリーズの回の番号を日付の順に付ける
- **一覧**：シリーズの記事は、いちばん新しい回だけを出す。ほかの回の行も、`hidden` を付けて HTML に入れておく。検索（`src/components/blog/PostSearch.astro`）が、サーバーに聞かずにページの中の行から探すためである
- **Nostr へのリンク**：記事の頭の、日付と読む時間の後ろに `nostr ↗` を置く。njump で記事を開く（`src/lib/blog/nostr-address.ts` の `nostrArticleUrl`）
- **投げ銭**：記事の終わりの共有のアイコンの隣に、Zap と Sponsor のボタンを置く（[投げ銭のボタン](#投げ銭のボタン)）

`src/content/blog-dev/` は、見た目を確かめるための記事である。
`astro dev` と、`LINA_DEV_PAGES=1` の build だけが読み込む（[css.md](css.md#見本のページ)）。

### 投げ銭のボタン

受け取り先は `src/lib/support.ts` に書く。
値を書いたものだけ、次の build からボタンが出る。
両方とも `undefined` なら、記事のページには何も出ない。

| 設定 | 出るもの |
| :-- | :-- |
| `LIGHTNING_ADDRESS` | Zap のボタン。押すと、その下にライトニングアドレス、コピーのボタン、ウォレットで開くリンクが出る。768px 以上では QR コードも出る |
| `GITHUB_SPONSORS_URL` | GitHub Sponsors を新しいタブで開く、Sponsor のリンク |

部品は `src/components/article/ArticleSupport.astro` で、`ArticleShare.astro` の slot に入れる。
リンクと QR コードの中身は、アドレスから作った LNURL である（`src/lib/lightning-address.ts`）。
アドレスの形が正しくないと、build が失敗する。
アドレスの持ち主がいるか、受け取れるかは確かめない。
QR コードは build のときに SVG にする（`src/lib/qr-code.ts`）ので、ブラウザーには QR コードを作るコードを送らない。
Zap のボタンはスクリプトが出すので、JavaScript が動かないときは Sponsor のリンクだけが残る。

## Markdown の変換

記事は Sätteri が HTML に変える。
プラグインは `src/markdown/` にあり、`astro.config.mjs` の `markdown` に並べている。
本文に使える記法は [markdown.md](markdown.md) にある。

| ファイル | すること |
| :-- | :-- |
| `highlight.ts` | コードの色分けを build のときに済ませる。インラインの style ではなく、`hl-keyword` のような役割のクラスを付ける。Astro の Shiki は使わない |
| `code-filename.ts` | コードブロックの言語の後ろに書いたファイル名を出す |
| `youtube.ts` | YouTube の動画の URL だけの段落を、近づいてから読み込むプレーヤーに替える |
| `article-images.ts` | 取り込んだ写真に大きさを付け、届いたときに文章が動かないようにする。写真は、近づいてから読み込む |
| `external-links.ts` | ほかのサイトへのリンクを新しいタブで開き、矢印と、読み上げ用の注記を付ける |
| `table-align.ts` | 表の列の揃えを、`style` 属性からクラスに替える。`style` 属性は Content Security Policy が止める |
| `a11y.ts` | タスクリストのチェックボックスに名前を付け、表をキーボードでもスクロールできる枠で包む |

`src/markdown/sample.md` は、使える記法を全部入れた見本の記事である。
開発用のページ `/dev/markdown/` で見られる。

## 機械が読むファイル

どれも、ページと同じように build のときに書く。

| URL | 作るもの | 中身 |
| :-- | :-- | :-- |
| `/rss.xml` | `src/lib/blog/blog-rss.ts` | 記事 |
| `/llms.txt` | `src/lib/llms.ts` | 言語モデルに向けた、サイトの説明 |
| `/text/ja.txt`、`/text/en.txt` | `src/lib/text-site.ts` | 80 桁のテキストにしたサイト。プロフィール、新しい記事 5 本、リンク、連絡先を載せる。端末用の絵を読めなかったときは、これを返す |
| `/sitemap-index.xml` | `@astrojs/sitemap` | ブログのページと、トップページ。トップページには、もう一方の言語と、`x-default` の `/` を添える。開発用のページと、`/` で終わらない URL は `src/lib/sitemap.ts` が外す |
| `/robots.txt` | `src/pages/robots.txt.ts` | AI のものも含めて、クローラーを全部許し、sitemap の場所を示す。Cloudflare が中身を変えることがある（[deployment.md](deployment.md#cloudflare-の設定)） |

メールアドレス、マシュマロ、プロフィールへのリンクは、`src/lib/profile-links.ts` に置く。
例外は、トップページのプロンプトの `github` と `zenn` で、行き先を `src/stage/lines.ts` に書いている。

## 画像

- **記事の写真**：`/img/<hash>.webp` に出す。build の前に、`scripts/import/` が `public/img/` に書く。ハッシュは、作者が記事に入れた元の画像から取るので、変換のしかたを変えても URL は変わらない。Nostr と Zenn も同じ URL を使う
- **記事の OGP 画像**：`/og/blog/<slug>.png` に出す。`src/lib/og/og-image.ts` が、記事のページの頭に似せて、Satori と sharp で描く。ページは workerd の中で作るが、workerd は sharp を読み込めない。そこで、`src/pages/og/images.json.ts` は描く画像の一覧だけを書き、build の終わりに `astro.config.mjs` の `ogImages()` が Node で描いて、一覧を消す。`astro dev` では描かない
- **ほかのページの OGP 画像**：`public/stage/` の `ogp-ja.jpg` と `ogp-en.jpg` で、舞台を写したものである
- **favicon と顔のマーク**：`public/favicon/` と `src/assets/icon/` にある。ブランドキットのファイルを、手を加えずに置いている
- **見本の記事の絵**：`src/assets/lgtm-fullbody.webp` は、背景の透けた PNG の一式（v2.1）から切り出した。一式は大きすぎてコミットできないので、手元の `~/Pictures/v2.1.zip` にある。作り直すときは、新しいディレクトリに展開して `bun run import:avatars <directory>/v2.1` を実行する

## キャッシュ

| パス | `Cache-Control` | 決めるもの |
| :-- | :-- | :-- |
| `/_astro/*`（名前にハッシュの入ったファイル） | `public, max-age=31536000, immutable` | Cloudflare のアダプター |
| `/stage/films/*`、`/stage/rigs/*`、`/stage/type.bin`、`/img/*` | `public, max-age=604800, stale-while-revalidate=31536000` | `public/_headers` |
| ページなど、ほかのファイル | `public, max-age=0, must-revalidate` | Workers Static Assets の既定値。`ETag` も付く |

Worker の返事のヘッダーは、Worker が自分で決める（`src/lib/server/api.ts`）。

ページは、開くたびに新しいかどうかを確かめる。
そのため、デプロイはすぐに反映され、消えたファイルの名前がページに残ることもない。

`public/_headers` の `/*` に `Cache-Control` を書いてはいけない。
書くと、アダプターが `/_astro/*` の規則を付けなくなる。
書いてしまったときは、`src/lib/server/api.test.ts` のテストが落ちる。

舞台の映像と絵は、中身が変わっても名前が変わらない。
そこで、`/stage/films/hero_about.bin?1a2b3c4d` のように、URL に版を付ける（`src/stage/assets.ts` の `stageAsset`）。
版は、`public/stage/` の `.bin` ファイル全部から取ったハッシュの先頭である（`astro.config.mjs` の `stageFilesVersion()`）。
`immutable` は付けない。
デプロイが行き渡る途中に来た人は、新しい URL で古いファイルや 404 を受け取ることがあり、それが残り続けてしまうためである。

## Content Security Policy

`astro.config.mjs` の `security.csp` を見て、`astro build` がページごとの方針を `<head>` の `<meta>` に書く。
Astro が、自分でまとめたスクリプトとスタイルのハッシュと、`font-src 'self'` を入れる。
残りは設定で足している。

| ディレクティブ | 足した値 | 使うもの |
| :-- | :-- | :-- |
| `img-src` | `'self' https://ikili.pro https://i.ytimg.com` | 記事の写真と、YouTube のサムネイル |
| `frame-src` | `https://www.youtube-nocookie.com` | 記事の中の動画 |
| `script-src` | `https://static.cloudflareinsights.com` | アクセス解析のスクリプト（[deployment.md](deployment.md#cloudflare-の設定)） |
| `script-src` | `stageBootScript()`（`src/stage/boot.ts`）のハッシュ | トップページを始めるスクリプト。`is:inline` のスクリプトのハッシュは、Astro が入れない。今は `<meta>` より前で動くので、このハッシュが効くのは、方針をヘッダーに移したときである |

- **`style` 属性は、どの要素にも書けない。** 方針が許していないので、値はクラスで渡す。`style` 属性と、`style` 属性として出力される `define:vars` があると、`src/styles/style-attributes.test.ts` が落ちる
- `frame-ancestors` は `<meta>` では効かないので、`Content-Security-Policy` ヘッダーで送る（[セキュリティのヘッダー](#セキュリティのヘッダー)）。このヘッダーに、ほかの方針は入れない

方針を確かめるときは、`bun run preview:worker` を実行してページを開く。
止められたものは、ブラウザーのコンソールに出る。
