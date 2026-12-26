# 開発の手引き

サイトの動かし方と、どこに何があるかを説明する。
エージェントは [AGENTS.md](../AGENTS.md) から読む。

## 始め方

Bun と Node.js の版は、`flake.nix` で決めている（x86_64 の Linux 用）。
Nix と [direnv](https://direnv.net/) があれば、`direnv allow` を 1 回実行すると、このディレクトリで両方が使えるようになる。
direnv が無ければ、`nix develop` を実行する。
ほかの環境では、Bun と、`package.json` の `engines` に合う Node.js を入れる。
残りは全部 `package.json` にある。

```sh
bun install
bun dev
```

`nix flake update` を実行すると、Bun と Node.js が nixpkgs のいちばん新しい版になる。

## コマンド

リポジトリの根で実行する。

| コマンド | すること |
| :-- | :-- |
| `bun dev` | 開発用のサーバーを `localhost:4321` に立てる |
| `bun run dev:write` | 書く画面を `localhost:8788` に立てる |
| `bun run build` | サイトを `.cloudflare/output/v1/` に build する。`LINA_DEV_PAGES=1` を付けると、見本のページと記事も入る |
| `bun run build:write` | 書く画面を `workers/write/.cloudflare/output/v1/` に build する |
| `bun preview` | 最後に build したものを、Worker と一緒に出す |
| `bun run preview:worker` | build してから、同じことをする |
| `bun run check` | 整形、lint、import の順番を調べる。`--write` を付けると直す |
| `bun run typecheck` | `.ts` と `.astro` の型を調べる |
| `bun run test` | 単体テストを動かす |
| `bun run a11y [path...]` | build したページのアクセシビリティを、ブラウザーで調べる |
| `bun run lighthouse` | build したページを Lighthouse で測る |
| `bun run import:articles --from <clone>` | 記事のリポジトリの clone から、公開中の記事を取り込む |
| `bun run deliver check`、`bun run deliver run` | `check` は Nostr と Zenn を記事と比べ、`run` は違うところを実際に送る |
| `bun run import:avatars <directory>` | 見本の記事の絵を、元の画像から作る |

## 文書

| 文書 | 中身 |
| :-- | :-- |
| [site.md](site.md) | Worker が答えるものとファイルで配るもの、言語、ブログ、Markdown、画像、キャッシュ、Content Security Policy |
| [css.md](css.md) | CSS の決まり、ブレークポイント、書体、見本のページ |
| [stage.md](stage.md) | トップページの舞台、絵と映像、動画 |
| [curl.md](curl.md) | `curl ikili.pro` への返事 |
| [writing-page.md](writing-page.md) | 記事を書く画面と、同期のテスト |
| [testing.md](testing.md) | テストと、ブラウザーでの検査 |
| [deployment.md](deployment.md) | ワークフロー、デプロイの手順、Cloudflare の設定 |
| [articles.md](articles.md) | 記事の下書きから取り下げまでと、準備に要る鍵の一覧 |
| [markdown.md](markdown.md) | 記事の本文に使える記法 |

## ディレクトリの構成

```text
/
├── docs/               # 上の文書
│   └── images/         # README の絵
├── public/             # そのまま配るファイル。`_headers` は静的なファイルのヘッダー
│   ├── favicon/        # ブランドキットの favicon
│   └── stage/          # 舞台が読み込むもの、トップページの OGP 画像、書体のライセンス
│       ├── films/      # 動きの映像
│       └── rigs/       # 人物の重ねた絵
├── scripts/            # サイトの build の外で動かすスクリプト
│   ├── a11y/           # `bun run a11y`
│   ├── articles-repo/  # 記事の非公開リポジトリの準備
│   ├── audit/          # 手で動かす検査（動き、ほかのサイトへのリンク）
│   ├── avatars/        # `bun run import:avatars`
│   ├── deliver/        # `bun run deliver`。Nostr と Zenn を公開中の記事に揃える
│   ├── import/         # `bun run import:articles`。公開中の記事をサイトに取り込む
│   └── lighthouse/     # Lighthouse の点数の表
├── src/                # サイト。`worker.ts` は build した Worker、`fetch.ts` はページ作り、`content.config.ts` は記事の定義
│   ├── assets/         # Astro が処理する画像
│   │   ├── curl-show/  # curl への返事に使う SSR の文字
│   │   ├── icon/       # ブランドキットの顔のマーク
│   │   └── name-logo/  # ネームロゴ
│   ├── components/     # Astro の部品と、そのスクリプトとテスト
│   │   ├── article/    # 記事のページ
│   │   ├── blog/       # 記事の一覧
│   │   ├── home/       # トップページ
│   │   ├── icons/      # プロフィールとフィードのロゴ
│   │   └── site/       # いくつものページで使うもの（ヘッダー、フッター、ページの頭）
│   ├── content/        # 記事
│   │   ├── blog/       # 公開中の記事。取り込みが書き、Git は無視する
│   │   └── blog-dev/   # 見た目を確かめるための記事
│   ├── dev/            # 開発用のページ（/dev/components/ と /dev/markdown/）
│   │   └── sections/   # /dev/components/ の区画
│   ├── i18n/           # 言語、言語ごとのパス、文言
│   ├── layouts/        # レイアウトと、`<head>` のタグ
│   ├── lib/            # 部品でもページでもないモジュール
│   │   ├── article/    # 文字としての記事（YAML、検査、Nostr と Zenn での形）
│   │   ├── blog/       # 記事の型、一覧、シリーズ、検索、RSS
│   │   ├── curl-show/  # curl への返事
│   │   ├── github/     # GitHub の API でのリポジトリの読み書き
│   │   ├── nostr/      # リレーと、離れた所での署名（NIP-46）
│   │   ├── og/         # OGP 画像
│   │   ├── server/     # Worker の経路
│   │   └── youtube/    # トップページの動画
│   ├── markdown/       # 記事のプラグインと CSS、見本の記事
│   ├── pages/          # URL ごとのファイル
│   │   ├── [lang]/     # どの言語にもあるページ
│   │   ├── ansi/       # curl への返事のファイル
│   │   ├── blog/       # /blog/ とその下
│   │   ├── og/         # 描く OGP 画像の一覧
│   │   └── text/       # サイトのテキスト版
│   ├── stage/          # トップページの舞台
│   │   ├── css/        # 舞台の CSS
│   │   ├── fonts/      # 大きな見出しの書体
│   │   ├── gl/         # 描画
│   │   ├── stills/     # 舞台の動かないブラウザーのための静止画
│   │   └── ui/         # 読む人が触るもの
│   ├── styles/         # ページで共有する CSS
│   ├── test/           # テストの道具と、文書のテスト
│   └── types/          # 型の無いモジュールの型
└── workers/
    └── write/          # 書く画面
        ├── build/      # Vite のプラグイン
        ├── public/     # ヘッダー、アイコン、マニフェスト
        └── src/        # コード
            ├── editor/ # エディター
            ├── photo/  # 写真の準備
            ├── shell/  # service worker と版
            ├── sync/   # 端末と GitHub の記事
            └── ui/     # 画面
```

`src/content/blog/` は、Git が無視するが、木に載せている。
`src/pages/<name>/` より下のディレクトリは URL の一部なので、載せていない。

## 依存の版の上書き

`package.json` の `overrides` は、`css-select`、`css-what`、`domutils` を、既知の問題が直った版にそろえる。
2026-12-26 の時点で、最新の `svgo`（Astro が使う）と `linkedom`（budoux が使う）が古い版を求めていて、待っても直らないためである。
どれも build のときに使う部品で、サイトの出力には入らない。
`svgo` と `linkedom` が新しい版を求めるようになったら、上書きを外し、`bun audit` に何も出ないことを確かめる。
