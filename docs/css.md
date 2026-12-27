# CSS と部品

トップページのほかのページの見た目と、その CSS の決まりを説明する。
トップページは配置も決まりの一部も別で、[stage.md](stage.md) にある。
書く画面は、自分の CSS（`workers/write/src/styles.css`）を持つ。

見た目は、少ない部品でできている。
等高線とオレンジの帯のある頭、箱の代わりにページを区切る細い線、読む人の端末の書体の文字である。
画面は、いつもダークである。
記事のほかの文字は、できるだけ少なくする。
文字の見えないアイコンには、支援技術のための名前と `title` を付ける。

## CSS を書く場所

CSS は、素の CSS で書く。
1 つの部品だけの見た目は、その部品の `<style>` に書く。
いくつもの部品で使うものは、次のファイルに書く。
`src/styles/` のものは `src/layouts/Layout.astro` が、`src/markdown/` のものは `src/components/article/ArticleBody.astro` が読み込む。
トップページが読み込むのは、`tokens.css` と `sr-only.css` だけである。

| ファイル | 中身 |
| :-- | :-- |
| `src/styles/tokens.css` | 色。ページの色のほとんどは、舞台の色（`--stage-*`）に別の名前を付けたものである。コードブロックの色は `--code-*`。書く画面もこのファイルを使うので、変えると書く画面の色も変わる |
| `src/styles/global.css` | ページの枠、中身の幅（`.page-width`。余白を含めて最大 1440px で、中央に置く）、書体、`html` の変数、リンク、キーボードのフォーカスの枠、スクロールの余白 |
| `src/styles/sr-only.css` | `.sr-only` と、フォーカスが来るまで隠しておく `.sr-only-focusable`（本文へ飛ぶリンクに使う） |
| `src/styles/parts.css` | 部品と記事の両方で使う形。斜めの札（`.slant-chip`）、ページの終わりの斜めのリンク（`.slant-button`）、角を切ったアイコンのボタン（`.notch-button`）、アコーディオン |
| `src/markdown/article.css` | Markdown からできる要素。`.article-body` の下に書く |
| `src/markdown/highlight.css` | コードブロック |

`global.css` の `html` には、次の変数がある。

| 変数 | 中身 |
| :-- | :-- |
| `--font-sans`、`--font-mono` | 書体（[書体](#書体)） |
| `--page-gutter` | ページの左右の余白。窓の幅に合わせて 16px から 64px まで変わる |
| `--header-h` | 上に留まるヘッダーの高さ |
| `--ease-out` | 動きの緩急 |
| `--slant` | 斜めの形の角度 |
| `--cut`、`--cut-s` | 切り欠いた角の大きさ |

## 決まり

最後の 1 つのほかは、破るとテストが落ちる（[testing.md](testing.md#css-のテスト)）。

- 色の値は `tokens.css` だけに書く。ほかの CSS とマークアップでは、トークン（`var(--text)` など）を使う。インラインの SVG には `currentColor` を使う。マスクの `black` は、透け具合を決めるだけなので書いてよい
- 使う変数は、どこかで定義しておく
- `style` 属性を書かない。[Content Security Policy](site.md#content-security-policy) が止める。値はクラスで渡す
- `prefers-reduced-motion: reduce` では、`transition` を全部止める
- 配置は、下のブレークポイントだけで変える
- `.page-width`、`--header-h`、`--ease-out` の値を、ほかの場所に書き直さない。クラスと変数を使う
- 部品が自分のマークアップの外の要素に見た目を付けるときは、そのセレクターだけを `:global()` で包む

CSS の変数を読めない場所には、色の値の写しがある。
トークンを変えたら、写しも直す。

| 写しのある場所 | テストが確かめるか |
| :-- | :-- |
| `src/lib/og/og-image.ts` と、2 つのレイアウトの `theme-color` | 確かめる |
| `src/stage/gl/stage.ts` と `src/stage/shots.ts`（WebGL で描くもの） | 確かめない |
| `workers/write/index.html` と `workers/write/public/manifest.webmanifest` | 確かめない |

## ブレークポイント

| 幅 | この幅から（`min-width: N`） |
| :------- | :------------------------------- |
| `768px`  | ヘッダーのロゴが、顔のマークからネームロゴに変わる。記事の行は、日付、題、種類が 1 行に並ぶ。記事の文字は 16px から 17px になる |
| `1024px` | ページの頭の帯が、縞の線と一緒にページの内側に立つ。記事には、目次の列が付く |

`@media`、`sizes`、`matchMedia` では、幅 N の広い側を `min-width: N`、狭い側を `max-width: N-1` と書く。
`767.98px` のような小数は使わない。
こうすると、ちょうど N px の窓は広い側になる。

舞台のブレークポイントは `em` で書いてあり、この表には無い。
404 のページの数字は、`@container` を使って、自分の箱の大きさで位置を変える。

## ヘッダーとナビゲーション

ヘッダー（`src/components/site/SiteHeader.astro`）は、トップページのほかの全ページにある。
トップページには、専用のバー（`src/components/home/TopBar.astro`）がある。
どちらにも、`about`、`blog`、`watch`、`mia`、`contact` の 5 つを並べる。

- バーでは、どれもトップページの中の場面へ移る
- ヘッダーでは、`blog` が `/blog/` へ移る。`/blog/` とその下のページでは、今いる場所の印が付く。ほかの 4 つは、トップページの場面へ移る（`src/components/site/site-nav.ts` の `navLinks`）

狭い画面では、ロゴを顔のマークにする。
こうすると、どの幅でも、メニューに畳まずに 5 つが収まる。
記事のページのヘッダーには、どこまで読んだかを示す線も付く（`src/components/article/article-reading.ts`）。

## 書体

書体は、Astro の Fonts API（`astro.config.mjs` の `fonts`）が build のときに Google Fonts から取ってくる。
ページは `/_astro/fonts/` から読み込み、ほかのサイトには取りに行かない。
書体を先読みするのは、トップページだけである。

| 変数 | 書体 | 太さ | 使う所 |
| :-- | :-- | :-- | :-- |
| `--font-sans` | 読む人の端末の日本語の書体 | 400、700、900 | 指定の無いところ全部 |
| `--font-heading` | Zen Kaku Gothic New。見出しに使う字だけ | 900 | 題と、記事の見出し |
| `--font-mono` | JetBrains Mono。日本語は `--font-sans` | 400〜800 | ナビゲーション、数字、日付、コード |
| `--font-stage` | Zen Kaku Gothic New。トップページに使う字だけ | 500、700、900 | トップページ（[stage.md](stage.md#書体)） |

- 部品では、この変数を使い、書体の名前を書かない。例外は `/blog/` の題だけで、舞台の見出しの書体のファイルを使う（`src/components/blog/BlogIndex.astro`）
- フォームの部品は `html` の `font-family` を引き継がないので、部品の側で `font: inherit` を付ける
- `--font-heading` に入るのは、`astro.config.mjs` の `HEADING_GLYPHS` にある字だけである。記事の題とシリーズと見出し（`src/lib/blog/post-texts-source.ts`）、404 のページの文がここに入る。無い字は端末の書体で描かれるので、**この書体で新しい種類の文を出すときは、ここに足す**。字の種類が約 1000 を超えると、Google は指定を無視して、書体を約 120 個に分けて返す。それでも表示はできるが、その分の `@font-face` が全ページに増える
- OGP 画像には、1 つの TrueType ファイルになった書体が要る。`src/lib/og/og-font.ts` が同じ場所から取ってくる。取れないと build が失敗するので、**build にはネットワークが要る**

## 見本のページ

`astro dev` では、開発用のページを 2 つ見られる。

- `/dev/components/`（`src/dev/components.astro`）は、部品の見本である。区画ごとのファイルは `src/dev/sections/`、中に入れるデータは `src/dev/samples.ts` にある。部品を足したら、区画のファイルを足して `components.astro` に並べる。トップページの部品は、舞台の上でしか動かないので載せていない
- `/dev/markdown/`（`src/dev/markdown.astro`）は、`src/markdown/sample.md` を記事と同じように出す。記法を足したら、例もここに足す

`LINA_DEV_PAGES=1 bun run build` で build すると、この 2 つと、`src/content/blog-dev/` の記事が入る。
撮影と検査のための build なので、デプロイはしない。
