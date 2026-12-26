# lina-blog

創好リナ（バーチャルイキリプログラマ）の個人サイト兼ブログ ikili.pro のリポジトリ。

- サイトは、Astro 7 で全ページを静的に生成し、Cloudflare Workers の Static Assets で配信する。Worker（`src/worker.ts` の Hono）が動くのは `/`、`/still`、`/api/*` だけである
- 記事の原稿は、非公開の別のリポジトリ（`lina-articles`）にある。そこのワークフローが、このリポジトリの `.github/workflows/deploy.yml` を呼び出して、サイト、Nostr、Zenn に出す
- 記事を書く画面（https://edit.ikili.pro）は、`workers/write/` にある
- サイトは 2026-12-26 に公開した。今は手元からデプロイしていて、ワークフローからのデプロイはまだ止めてある（[docs/deployment.md](docs/deployment.md)）。残りの作業は GitHub の issue にある

## 作業の前に読むもの

| 作業 | 読むもの |
| --- | --- |
| コマンド、ディレクトリの構成、文書の一覧 | [docs/development.md](docs/development.md) |
| ページ、ルート、Worker、画像、キャッシュ、CSP | [docs/site.md](docs/site.md) |
| 見た目、CSS、部品、フォント | [docs/css.md](docs/css.md) |
| トップページ（`src/components/home/`、`src/stage/`） | [docs/stage.md](docs/stage.md) |
| curl への返事（`src/lib/curl-show/`） | [docs/curl.md](docs/curl.md) |
| 書く画面（`workers/write/`） | [docs/writing-page.md](docs/writing-page.md) |
| 記事の取り込み（`scripts/import/`）、配信（`scripts/deliver/`）、検査と変換（`src/lib/article/`） | [docs/articles.md](docs/articles.md) |
| 記事の本文の記法（`src/markdown/`） | [docs/markdown.md](docs/markdown.md) |
| テストと検査 | [docs/testing.md](docs/testing.md) |
| ワークフローとデプロイ | [docs/deployment.md](docs/deployment.md)、[docs/articles.md](docs/articles.md) |

Astro の機能を使うときは、公式のガイドも読む: https://docs.astro.build

**動きを変えたら、その文書も同じ PR で直す。** `src/…` のように書いたパスと、文書どうしのリンクが切れていないかは、テスト（`src/test/docs.test.ts`）が確かめる。中身が合っているかは、テストでは分からない。

## 開発

Bun と Node.js の版は `flake.nix` で決め、CI も同じ版を使う。direnv を使わないシェルでは、`nix develop --command <コマンド>` で実行する。

- **dev サーバー**は背景で立てる: `bunx astro dev --background`。`bunx astro dev stop`、`bunx astro dev status`、`bunx astro dev logs` で扱う
- **書く画面**は `bun run dev:write`（`cf dev`）で立てる。背景に回らないので、エージェントが立てるときは `timeout` を付ける
- **部品の見本**は `/dev/components/` で見る。部品を足したら、`src/dev/sections/` に区画のファイルを足し、`src/dev/components.astro` に並べる
- **build したページから撮るとき**は、`LINA_DEV_PAGES=1 bun run build` で build する。見本のページと、表示確認用の記事（`src/content/blog-dev/`）が入る
- **記事のある状態**を確かめるときは、`bun run import:articles --from <lina-articles の clone> --local` の後に `bun run build` を実行する。`src/content/blog/` と `public/img/` は取り込みが書き、git は無視する

## してはいけないこと

- `bun run deliver run` は、Nostr と Zenn に実際に送る。頼まれたときだけ実行する
- 書く画面を `lina-articles` につないで試さない。試験用のリポジトリを使う
- 舞台の素材は、このリポジトリの外の道具の出力なので、手で書き換えず、作り直しを作者に頼む。人物の絵と映像と帯の文字（`public/stage/`）、静止画（`src/stage/stills/`）、大きな見出しの書体（`src/stage/fonts/`）がそれにあたる
- 3D モデルを、このリポジトリに入れない

## 直す場所

- 色は `src/styles/tokens.css`。CSS 変数を読めない所の写しは、[docs/css.md](docs/css.md#決まり) の表にある
- 画面の文言は `src/i18n/ui.ts`、リナとミアのセリフは `src/stage/lines-ja.ts` と `src/stage/lines-en.ts`
- README は、サイトの説明、技術、ライセンスだけを短く書く。実装の説明は `docs/` に書き、隠し機能（curl への返事など）は README に書かない
- 二人を描いた画像と映像は、販売されている 3D アバターから作っている。アバターそのものの権利は作者にあるので、すべての権利が創好リナにあるとは書かない
- 記事の frontmatter の項目、検査、結果の説明、鍵を変えたら、`docs/articles.md` も直す
- 書く画面の保存と同期の決まり（`workers/write/src/sync/`）を変えたら、無作為のテストに、その決まりが守られているかの確かめも足す

## PR を作る前の検査

CI（`.github/workflows/ci.yml`）と同じ検査を、手元で通す: `bunx biome ci`、`bun run typecheck`、`bun run test`、`bun run build`、`bun run build:write`。
