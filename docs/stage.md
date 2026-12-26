# 舞台

トップページ（`/ja/`、`/en/`）は、窓いっぱいの舞台である。
舞台には 6 つの場面（`#hero`、`#about`、`#blog`、`#watch`、`#mia`、`#contact`）があり、場面ごとに決まった姿勢がある。
`#mia` には創好ミアが、`#contact` には 2 人が、ほかの場面には創好リナが立つ。
場面を移ると、カメラも次の場面まで動く。

ブラウザーの中に、人物の 3D モデルは無い。
前もって描いた絵を `public/stage/` から読み込み、WebGL2 で描いた背景に重ねている。
描画のライブラリは使っていない。

## ファイルの場所

| パス | 中身 |
| :-- | :-- |
| `src/components/home/` | HTML。バー、6 つの場面、canvas、操作のボタン、ミアの窓 |
| `src/layouts/StageLayout.astro` | ページのレイアウト |
| `src/i18n/ui.ts` | 文言 |
| `src/stage/lines-ja.ts`、`src/stage/lines-en.ts` | リナとミアのセリフ |
| `src/stage/boot.ts` | `<head>` に入れるスクリプト。読み込むファイルの細かさを選び、最初の数個を取りに行く |
| `src/stage/index.ts` | ページのスクリプトの入口。ほかのものを全部始める |
| `src/stage/director.ts` | どの映像と絵をいつ出すか。読む人がスクロールを続けている間も決める |
| `src/stage/blend.ts` | 2 つの見え方の間の計算。カメラ、色合い、壁の文字をつなぐ |
| `src/stage/shots.ts` | 場面ごとの姿勢と構図 |
| `src/stage/life.ts` | 人物の呼吸、まばたき、視線、口の動き |
| `src/stage/gl/` | 描画。背景、映像、重ねた絵、影、壁の文字 |
| `src/stage/ui/` | 読む人が触るもの。場面、人物、ミアの窓、ロゴの後ろのプロンプト、動画の一覧 |
| `src/stage/stage.css`、`src/stage/css/` | CSS（[CSS](#css)） |

## 絵と映像

| `public/stage/` のパス | 中身 |
| :-- | :-- |
| `films/` | 映像。色の横に、透け具合も入っている。幕開け、場面から次の場面への移動（`hero_about.bin` など）、場面ごとに人物を 1 周するもの（`turn_hero.bin` など）がある |
| `rigs/` | 場面ごとの人物と、窓の中のミアの、重ねた絵。1 枚ずつ曲げて、場面が出ている間の呼吸、まばたき、視線の動きを作る |
| `type.bin` | 壁の文字の輪郭。どこに何があるかは `src/stage/gl/type-index.json` に書いてあるので、2 つを一緒に替える |

名前に `@2` と `@3` の付いたものは、同じ絵の細かい版である。
画面、機械、回線に合わせて、`src/stage/boot.ts` が選ぶ。

**これらのファイルは、ここでは直さない。**
`src/stage/stills/` の静止画や `src/stage/fonts/` の書体と同じく、このリポジトリの外にある、公開していない道具で作っている。
変えるときは、その道具で作り直したものに置き換える。
3D モデルはこのリポジトリに無く、入れてはいけない。

## 舞台が動かないとき

WebGL2 か JavaScript の使えないブラウザーと、WebGL をソフトウェアで描くことになる機械では、舞台の代わりに静止画を出す。
1.5 秒たっても舞台が始まらないときも、始まるまで静止画を出す。
どの場合も、文章は同じである。

## CSS

`src/stage/stage.css` が、`src/stage/css/` のファイルを順に読み込む。
**この順番には意味がある。** ほかの大きさの画面と、読む人の設定のための規則は、それが書き換える規則より後に置く。

CSS の色は、ほかのページと同じく `src/styles/tokens.css` から取る。
WebGL で描くものの色は `src/stage/gl/stage.ts` と `src/stage/shots.ts` に書いてあり、トークンと揃っているかを確かめるテストは無い。

舞台では、大きさを `rem` と `em` で、ブレークポイントを `em` で書く。
読む人が決めた文字の大きさに、ページ全体を合わせるためである。
動きは、`prefers-reduced-motion: reduce` のときと、ページのボタンを押したときに、舞台の側のやり方で止める。

そのため、ブレークポイント、ページの幅、`--header-h` と `--ease-out`、`transition: none` のテストは、`src/stage/` を調べない（`src/test/stage.ts`）。
CSS のほかのテストは、舞台も調べる。

## 書体

**`--font-stage`** は、太さごとに 1 つのファイルで、ページに出る字だけが入っている。
書体を丸ごと使うと、`@font-face` だけで 270KB がページに入る。映像より先に画面に出したいページには重すぎる。
入れる字は、build のときに `src/stage/glyphs.ts` の `stageGlyphs()` が集める。
ページの文言、リナとミアのセリフ、動画の題、新しい記事の題と説明である。
無い字は端末の書体で描かれるので、**ページに新しい種類の文を足すときは、ここにも足す**。

**`src/stage/fonts/stage-title.woff2`** は、大きな見出しの書体である。
Zen Kaku Gothic New の 900 で、かなと約物の周りを詰めてあり、見出しの字だけが入っている。
無い字は `--font-stage` で描かれる。
`@font-face` は `src/stage/css/base.css` にある。

## 新しい動画

ページには、チャンネルの新しい動画を 4 本出す。
動画は 2 回に分けて入れる。

1. `astro build` が、YouTube の RSS フィードを読んで、動画をページに書く。読めないときは、`src/lib/youtube/featured-videos.ts` にある、手で選んだ動画を書く
2. ページを開いたときに `GET /api/videos` を呼び、今の動画に差し替える（`src/stage/ui/tv.ts`）。新しい動画を出すたびにデプロイしなくて済む。YouTube がほかのサイトのページから読むことを許していないので、ページが直接フィードを読むことはできない

| 状態 | 本文 | どんなとき |
| :-- | :-- | :-- |
| 200 | `{"videos":[…],"large":true,"fonts":[…]}` | 動画を返す（`src/lib/youtube/newest-videos.ts` の `NewestVideos`） |
| 503 | `{"ok":false,"error":"unavailable"}` | フィードを読めなかった。ページは、build のときの動画をそのまま出す |

返事は、Cloudflare のデータセンターごとに 5 分、ブラウザーに 1 分ためる。
フィードに入っているショート動画は、縦長で枠に合わないので出さない。
`fonts` は、動画の題のうち `--font-stage` に無い字を、太さごとに Google Fonts から取った小さな書体である。

Workers Caching（`cloudflare.config.ts` の `cache`）は使わない。
使うと、今は無料の、静的なファイルへのリクエストにも課金されるためである。

## テスト

- `src/stage/director.test.ts` は、ブラウザーの代わり（`src/test/fake-browser.ts`）と、`public/stage/` の本物のファイルを使って、`director.ts` を Node で動かす。画面が固まるときと、違う場面で止まるときに落ちる
- `src/stage/contracts.test.ts` は、場面の id のように、部品とスクリプトが文字で書いて揃えているだけの名前を確かめる
