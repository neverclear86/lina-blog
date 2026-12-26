<a href="https://ikili.pro"><img src="public/stage/ogp-ja.jpg" alt="創好リナ。バーチャルイキリプログラマ。IT技術で遊び尽くす。" width="100%"></a>

<p align="center">
  <strong>バーチャルイキリプログラマ、創好リナの公式サイト <a href="https://ikili.pro">ikili.pro</a> のリポジトリです。</strong>
</p>

<p align="center">
  <a href="https://ikili.pro">サイト</a>　/　<a href="https://ikili.pro/blog/">ブログ</a>　/　<a href="https://www.youtube.com/@LinaTsukusu">YouTube</a>　/　<a href="https://x.com/TsukusuLina">Twitter(自称X)</a>　/　<a href="https://nostter.app/npub1ljnatxkrh9mqzkj5h5pu6s97yk582xzdqp55afcch98rsaadec9sz4g9vt">Nostr</a>　/　<a href="https://zenn.dev/linatsukusu">Zenn</a>
</p>

<img src="docs/images/band.svg" alt="" width="100%">

## `$ whoami` 創好リナ

> **僭越ながらバーチャルイキリプログラマをやらせていただいております。**<br>
> フリーランスエンジニア兼個人勢プログラマVTuberです。<br>
> 役に立つ情報よりもプログラミングとエンジニアが面白すぎるのを伝えたいです。

<table>
  <tr><td><strong>Works</strong></td><td>フリーランスエンジニア(主にWeb系)</td></tr>
  <tr><td><strong>Likes</strong></td><td>自動化 / 美しいコード / LT / 様子のおかしい技術 / Minecraft / VR</td></tr>
  <tr><td><strong>好きな言語</strong></td><td>TypeScript / Gleam / Emela</td></tr>
  <tr><td><strong>活動内容</strong></td><td>自動化ゲーム配信 / 変なもの紹介 / AItuber <a href="https://ikili.pro/ja/#mia">創好ミア</a>の開発とプロデュース</td></tr>
</table>

## `$ ls` サイトの中

<table>
  <tr>
    <td width="50%"><a href="https://ikili.pro/ja/#about"><img src="docs/images/about.webp" alt="プロフィールの場面。リナがこちらに片手を伸ばしている"></a></td>
    <td width="50%"><a href="https://ikili.pro/ja/#blog"><img src="docs/images/blog.webp" alt="「書いてみた」の場面。リナが宙に座ってノートPCを打っている"></a></td>
  </tr>
  <tr>
    <td><strong>プロフィール</strong><br>創好リナについて</td>
    <td><strong>書いてみた</strong><br>技術の記事と日記。続きは<a href="https://ikili.pro/blog/">ブログ</a>へ</td>
  </tr>
  <tr>
    <td><a href="https://ikili.pro/ja/#watch"><img src="docs/images/watch.webp" alt="「動画/配信」の場面。リナが背中越しにピースをしている"></a></td>
    <td><a href="https://ikili.pro/ja/#mia"><img src="docs/images/mia.webp" alt="創好ミアの場面。ミアが指を立てて話している"></a></td>
  </tr>
  <tr>
    <td><strong>動画/配信</strong><br>YouTube の新しい動画</td>
    <td><strong>創好ミア</strong><br>リナの秘書兼AItuber。質問もできます</td>
  </tr>
</table>

ここに書いていない仕掛けもあります。探してみてください。

## `$ man ikili.pro` しくみ

- **トップページは、画面いっぱいの舞台です。** リナとミアは、前もって描いた絵を WebGL2 で動かしています。描画のライブラリは使っていません。動きはボタンで止められ、端末の「動きを減らす」設定にも従います。
- **ブログは、軽さと読みやすさを優先しています。** 舞台のような表現は使わず、文章とコードを読むためのページにしています。
- **ページは全部、前もって作ったファイルです。** [Astro](https://astro.build) で生成し、[Cloudflare Workers](https://workers.cloudflare.com) から配信しています。
- **記事を書く画面も自作です。** スマートフォンでも、電波の無い場所でも書けます。書いた記事は、サイトのほかに Nostr と Zenn にも出せます。

## `$ bun dev` 手元で動かす

[Bun](https://bun.sh) と Node.js を使います。[Nix](https://nixos.org) があれば、`nix develop` で同じ版が揃います。

```sh
bun install
bun dev
```

`http://localhost:4321` で開きます。コマンドの一覧、ディレクトリの構成、実装の説明は [docs/development.md](docs/development.md) にあります。

## `$ ping` お問い合わせ

<a href="https://ikili.pro/ja/#contact"><img src="docs/images/contact.webp" alt="お問い合わせの場面。リナが親指を立て、隣でミアが手を挙げている" width="100%"></a>

コラボのお誘い、お仕事の依頼は <contact@ikili.pro> へ。[Twitter(自称X)](https://x.com/TsukusuLina) の DM でも受け付けています。

<img src="docs/images/band.svg" alt="" width="100%">

## `$ cat LICENSE` ライセンス

コードは [MIT License](LICENSE) です。次のものは MIT License の対象外で、創好リナがすべての権利を持ちます。

- 創好リナと創好ミアのキャラクター。このリポジトリのどこにあっても、二人や ikili.pro のブランドを描いたイラスト、ロゴ、映像、ドット絵、スクリーンショットを含みます（`public/`、`src/assets/`、`src/stage/stills/`、`docs/images/` など）
- サイトに載せた記事と文章

`src/stage/fonts/` の書体も MIT License の対象外です。Zen Kaku Gothic New から作ったもので、SIL Open Font License 1.1 に従います（[LICENSE.txt](src/stage/fonts/LICENSE.txt)）。

<sub>The code is under the MIT License. The characters Tsukusu Lina and Tsukusu Mia, the images and films that depict them or the ikili.pro brand, and the written content are not: all rights are reserved by Tsukusu Lina. The font in <code>src/stage/fonts/</code> is under the SIL Open Font License 1.1.</sub>
