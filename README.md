<a href="https://ikili.pro"><img src="public/stage/ogp-ja.jpg" alt="創好リナ公式サイト ikili.pro" width="100%"></a>

<p align="center">
  <strong>バーチャルイキリプログラマ、創好リナの公式サイト兼ブログ <a href="https://ikili.pro">ikili.pro</a> のリポジトリです。</strong>
</p>

<img src="docs/images/band.svg" alt="" width="100%">

## `$ ls` サイトの中

<table>
  <tr>
    <td width="50%"><a href="https://ikili.pro/ja/#blog"><img src="docs/images/blog.webp" alt="「書いてみた」の場面。リナが宙に座ってノートPCを打っている"></a></td>
    <td width="50%"><a href="https://ikili.pro/ja/#watch"><img src="docs/images/watch.webp" alt="「動画/配信」の場面。リナが背中越しにピースをしている"></a></td>
  </tr>
  <tr>
    <td><a href="https://ikili.pro/ja/#mia"><img src="docs/images/mia.webp" alt="創好ミアの場面。ミアが指を立てて話している"></a></td>
    <td><a href="https://ikili.pro/ja/#contact"><img src="docs/images/contact.webp" alt="お問い合わせの場面。リナが親指を立て、隣でミアが手を挙げている"></a></td>
  </tr>
</table>

- **トップページ**: 画面いっぱいの舞台で、創好リナと創好ミアが場面ごとに動きます。日本語と英語があります。
- **ブログ**: 技術の記事と日記です。舞台のような表現は使わず、軽さと読みやすさを優先しています。
- **記事を書く画面**: ブログの記事を書くための自作の Web アプリです。スマートフォンでも、電波の無い場所でも書けます。書いた記事は、サイトのほかに Nostr と Zenn にも出せます。

ここに書いていない仕掛けもあります。探してみてください。

## `$ man ikili.pro` 技術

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

<img src="docs/images/band.svg" alt="" width="100%">

## `$ cat LICENSE` ライセンス

コードは [MIT License](LICENSE) です。次のものは MIT License の対象外なので、許可なく使わないでください。

- 創好リナと創好ミアのキャラクターと、二人や ikili.pro のブランドを描いた画像、ロゴ、映像（`public/`、`src/assets/`、`src/stage/stills/`、`docs/images/` など、このリポジトリのどこにあっても同じです）
- サイトに載せた記事と文章

二人を描いた画像と映像は、販売されている 3D アバターを使って作りました。アバターそのものの権利は、それぞれの作者にあります。3D モデルは、このリポジトリに入っていません。

`src/stage/fonts/` の書体も MIT License の対象外です。Zen Kaku Gothic New から作ったもので、SIL Open Font License 1.1 に従います（[LICENSE.txt](src/stage/fonts/LICENSE.txt)）。

<sub>The code is under the MIT License. The characters Tsukusu Lina and Tsukusu Mia, the images and films that depict them or the ikili.pro brand, and the written content are not, and may not be used without permission. The images and films of the two were made with commercially sold 3D avatars, whose rights belong to their creators. The 3D models are not in this repository. The font in <code>src/stage/fonts/</code> is under the SIL Open Font License 1.1.</sub>
