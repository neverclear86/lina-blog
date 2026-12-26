# テストと検査

| コマンド | 確かめること | CI |
| :-- | :-- | :-- |
| `bunx biome ci` | 整形、lint、import の順番 | 動く |
| `bun run typecheck` | `.ts` と `.astro` の型 | 動く |
| `bun run test` | 単体テスト | 動く |
| `bun run build`、`bun run build:write` | サイトと書く画面を build できること | 動く |
| `bun run lighthouse` | 4 つのページの Lighthouse の点数 | 動く |
| `bun run a11y` | アクセシビリティ（ブラウザーで調べる） | 動かない |
| `node scripts/audit/reduced-motion.mjs --root . --port 4612` | `prefers-reduced-motion: reduce` でも動いてしまうもの | 動かない |
| `node scripts/audit/external-links.mjs` | ほかのサイトへのリンク | 動かない |

PR を作る前に、上の 4 行を通す。
`.github/workflows/ci.yml` が動かすものと同じである。

## 単体テスト

テストは、確かめるコードの隣に `<name>.test.ts` の名前で置く。
Worker の経路は `app.request()` で、Markdown のプラグインは Sätteri の `markdownToHtml()` で試す。
ページの見た目は、開発用のページを目で見て確かめる（[css.md](css.md#見本のページ)）。

次のものには、専用のテストがある。

- 舞台：[stage.md](stage.md#テスト)
- 書く画面の同期：[writing-page.md](writing-page.md#同期の無作為のテスト)
- 文書：`src/test/docs.test.ts` は、`README.md`、`AGENTS.md`、`docs/` に書いた `src/…` のようなパスが無いときと、リンク先の文書や見出しが無いときに落ちる。`src/test/structure.test.ts` は、[development.md](development.md#ディレクトリの構成) の木が実際のディレクトリと違うときに落ちる

### CSS のテスト

`src/test/css-source.ts` が、`.css` ファイルと `.astro` の `<style>` を、条件の付いた規則として読む。
文字列を探すのではなく、「どの規則がこのプロパティを決めているか」を調べられる。

| `src/styles/` のテスト | 落ちるとき |
| :-- | :-- |
| `tokens.test.ts` | 文字に使う色の組が 4.5:1（WCAG AA）を、意味を持つ線や印の色が 3:1 を下回る |
| `hardcoded-colors.test.ts` | `tokens.css` の外に色を書いた |
| `token-references.test.ts` | 代わりの値の無い `var(--name)` が、定義の無い変数を読んでいる。ブラウザーは、これを知らせない |
| `breakpoints.test.ts` | `min-width` か `max-width` が、[css.md](css.md#ブレークポイント) の表に無い |
| `reduced-motion.test.ts` | `prefers-reduced-motion: reduce` で止めていない `transition` がある |
| `page-width.test.ts`、`header-ease-variables.test.ts` | 中身の幅、ヘッダーの高さ、動きの緩急の値を、`global.css` の外に書き直した |
| `style-attributes.test.ts` | `.astro` に `style` 属性か `define:vars` がある |

## ブラウザーでの検査

build したページを、Playwright の Chromium で開いて調べる。
Chromium が無ければ、`bunx playwright install chromium` で入れる。
先に build しておく。`LINA_DEV_PAGES=1` を付けると、見本の記事と開発用のページも調べられる。

**`bun run a11y`** は、全ページを 1440px と 390px で開く。
axe の結果に `serious` か `critical` のものがあるときと、`color-contrast` のものがあるときに落ちる。
グラデーションや画像に重なる文字など、axe がコントラストを決められないものは、`scripts/a11y/run.ts` が、字を隠して撮った画面から測る。
4.5:1（大きな文字は 3:1）を下回ると落ちる。
パスか `--widths` を付けると、範囲を絞れる。
字を隠すスタイルを止めてしまうので、Content Security Policy は外して開く。

**`node scripts/audit/reduced-motion.mjs --root . --port 4612`** は、トップページのほかの全ページを開く。
トップページを外すのは、動きを減らす設定でも、場面の切り替えのフェードが残るためである。
ページを開いたとき、Tab を押したとき、ポインターを重ねたとき、スクロールしたとき、クリックしたときに動くアニメーションと transition を数え、1 つでも残っていれば落ちる。
`--motion no-preference` を付けると、一覧を出すだけになる。

**`node scripts/audit/external-links.mjs`** は、ほかのサイトへのリンクに、`target="_blank"`、`rel="noopener"`、新しいタブで開くという注記のどれかが無いときに落ちる。
サイトの中へのリンクに `target="_blank"` か注記があるときも落ちる。
`--skip <css>` を付けると、そのセレクターに合う要素の中のリンクを飛ばす。

## Lighthouse

`bun run lighthouse` は、`/ja/`、`/en/`、`/blog/`、`/blog/dev-preview-sample/` を、スマートフォンの条件で 3 回ずつ測る（`lighthouserc.cjs`）。
先に `LINA_DEV_PAGES=1` で build しておく。

- Performance がページごとの目標を下回ると落ちる。目標は `/blog/` が 95 で、ほかのページはそれより低い
- ほかの項目は、95 を下回っても警告だけを出す

`astro preview` は、自分で立てる。
ポートは 4321 で、`LHCI_PORT` で変えられる。
結果は `.lighthouseci/` に残る。
Chrome が見つからないときは、`CHROME_PATH` で場所を教える。
`bun scripts/lighthouse/report.ts` は、CI がジョブの要約に書くものと同じ表を出す。

## 整形と型

Biome は、`.astro` の中の式（`{items.map((item) => (…))}`）も整形する。
式の中の要素は、`{` のある行を基準に字下げする。
違う書き方は、`bun run check --write` が直す。
Markdown は整形しない（`biome.json`）。Biome の整形が、frontmatter の入れ子の項目（`sponsor`）を壊すためである。

`bun run typecheck` は、`astro check` ではなく、TypeScript 7 の `tsc` を動かす。
`astro check` には TypeScript 6 が要る。
`.astro` ファイルは、`@astrojs/ts-content-mapper`（`tsconfig.json` の `contentMappers`）を通して読む。
`--runExternalCode` を付けないと、`tsc` はこのパッケージを無視する。
