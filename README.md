<a href="https://ikili.pro"><img src="public/stage/ogp-ja.jpg" alt="創好リナ公式サイト ikili.pro" width="100%"></a>

# ikili.pro

バーチャルイキリプログラマ、創好リナの公式サイト兼ブログ [ikili.pro](https://ikili.pro) のリポジトリです。

## サイトについて

- **トップページ**: 画面いっぱいの舞台で、創好リナと創好ミアが場面ごとに動きます。日本語と英語があります。
- **ブログ**: 技術の記事と日記です。舞台のような表現は使わず、軽さと読みやすさを優先しています。
- **記事を書く画面**: ブログの記事を書くための自作の Web アプリです。スマートフォンでも、電波の無い場所でも書けます。書いた記事は、サイトのほかに Nostr と Zenn にも出せます。

ここに書いていない仕掛けもあります。探してみてください。

## 技術

| 部分 | 使っているもの |
| :-- | :-- |
| ページ | [Astro](https://astro.build) で全ページを静的に生成 |
| 配信 | [Cloudflare Workers](https://workers.cloudflare.com) の Static Assets と [Hono](https://hono.dev) |
| トップページの舞台 | 前もって描いた絵を WebGL2 で動かす。描画のライブラリは使っていない |
| 書く画面 | [CodeMirror](https://codemirror.net) のエディターと、GitHub のリポジトリとの同期 |
| 開発 | TypeScript、[Bun](https://bun.sh)、[Nix](https://nixos.org)、[Biome](https://biomejs.dev)、[Vitest](https://vitest.dev) |

手元で動かすには、Bun と Node.js を入れて次を実行します。Nix があれば、`nix develop` で同じ版が揃います。

```sh
bun install
bun dev
```

コマンドの一覧、ディレクトリの構成、実装の説明は [docs/development.md](docs/development.md) にあります。

## ライセンス

コードは [MIT License](LICENSE) です。次のものは対象外で、創好リナがすべての権利を持ちます。

- 創好リナと創好ミアのキャラクターと、二人や ikili.pro のブランドを描いたイラスト、ロゴ、映像、ドット絵など。このリポジトリのどこにあっても同じです（`public/`、`src/assets/`、`src/stage/stills/` など）
- サイトに載せた記事と文章

`src/stage/fonts/` の書体も対象外です。Zen Kaku Gothic New から作ったもので、SIL Open Font License 1.1 に従います（[LICENSE.txt](src/stage/fonts/LICENSE.txt)）。

<sub>The code is under the MIT License. The characters Tsukusu Lina and Tsukusu Mia, the images and films that depict them or the ikili.pro brand, and the written content are not: all rights are reserved by Tsukusu Lina. The font in <code>src/stage/fonts/</code> is under the SIL Open Font License 1.1.</sub>
