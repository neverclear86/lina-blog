# lina-blog

創好リナ（バーチャルイキリプログラマ）の個人サイト兼ブログ ikili.pro のリポジトリ。Astro 7 でほぼ全ページを静的に生成し、Cloudflare Workers（Static Assets と、`src/fetch.ts` の Hono）で配信する。記事の公開は、サイトとは別の Worker（`workers/publish/`、Hono）が受け持つ。計画は GitHub の issue にあり、公開までの残りは #60 にまとめてある。

## 開発

Bun と Node.js の版は `flake.nix` で決め、CI も同じ版を使う。direnv を使わないシェルでは、`nix develop --command <コマンド>` で実行する。

dev サーバーは背景で立てる。

```
astro dev --background
```

背景のサーバーは `astro dev stop`、`astro dev status`、`astro dev logs` で扱う。

部品の見本は dev サーバーの `/dev/components/`（区画のファイルは `src/dev/sections/`、並べるのは `src/dev/components.astro`）で見る。部品を足したら区画のファイルを足し、`components.astro` に並べる。build したページから撮るときは `LINA_DEV_PAGES=1 bun run build` で build する（README の「CSS」）。この build には表示確認用の記事（`src/content/blog-dev/`）も出るので、記事のある状態もこの build で撮る。

画面のアクセシビリティの自動チェックは、`LINA_DEV_PAGES=1 bun run build` の後に `bun run a11y` で行う（axe と、axe が判定できない文字のコントラストの画素検査。README の「Commands」）。CI には載せていない。

公開用 Worker（`workers/publish/`）は `bun run dev:publish`（`cf dev`）で立てる。シークレットは `workers/publish/.dev.vars.example` を `workers/publish/.dev.vars` に写して置く。`cf dev` は背景に回らないので、エージェントが立てるときは `timeout` を付ける。

記事の同期スクリプト（`scripts/sync/`）は `bun run sync -- --vault <Vault のルート>` で実行する。公開用 Worker の URL と共有シークレットを環境変数 `PUBLISH_URL`、`PUBLISH_TOKEN` に置く。`--dry-run` は `GET /articles` だけを送って差分を出すが、この 2 つは要る。結果は標準出力の JSON で、エラーがあれば終了コードが 1 になる。

## ドキュメント

Astro のドキュメント: https://docs.astro.build

関係する作業の前に、次のガイドを読む。

- [ページ、動的ルート、ミドルウェアの追加](https://docs.astro.build/en/guides/routing/)
- [Astro のコンポーネント](https://docs.astro.build/en/basics/astro-components/)
- [React、Vue、Svelte などのフレームワークのコンポーネント](https://docs.astro.build/en/guides/framework-components/)
- [コンテンツの追加と管理](https://docs.astro.build/en/guides/content-collections/)
- [スタイルと Tailwind](https://docs.astro.build/en/guides/styling/)
- [多言語対応](https://docs.astro.build/en/guides/internationalization/)

公開用 Worker と記事の同期スクリプトの作業の前に、[公開用 Worker の API の取り決め](docs/publish-api.md)を読む。記事のプロパティ、Obsidian の記法の扱い、同期のエラーや出力を変える作業では、[Vault の記事の書き方と同期](docs/vault-sync.md)も合わせて直す。

記事の本文の書き方（Markdown と、記事に生の HTML で書くメッセージボックスとアコーディオン）の作業の前に、[記事の本文の書き方](docs/markdown.md)を読む。

トップページ（`src/components/home/`、`src/stage/`）の作業の前に、README の「The stage」と「Fonts」を読む。文言は `src/i18n/ui.ts`、リナとミアのセリフは `src/stage/lines-ja.ts` と `src/stage/lines-en.ts` で直す。人物の絵と映像、帯の文字（`public/stage/`）、静止画（`src/stage/stills/`）、大きな見出しの書体（`src/stage/fonts/`）は、このリポジトリの外の道具の出力なので、手で書き換えず、作り直しを作者に頼む。3D モデルは、このリポジトリに入れない。

## PR を作る前の検査

CI（`.github/workflows/ci.yml`）と同じ検査を、手元で通す: `bunx biome ci`、`bun run typecheck`、`bun run test`、`bun run build`。
