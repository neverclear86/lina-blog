# 記事の原稿と公開

記事の原稿は、非公開のリポジトリ `neverclear86/lina-articles` に置く。
`main` に push すると、そのリポジトリのワークフローが、`published: true` の記事をサイト、Nostr、Zenn に揃える。
このリポジトリ（lina-blog）には、記事をコミットしない。

原稿は、書く画面（https://edit.ikili.pro）か、clone と普通のエディターで書く。
どちらで書いても、ファイルの形と公開の決まりは同じである。
本文に使える記法は [記事の本文の書き方](markdown.md) にある。

## 原稿の置き場所

```
lina-articles
  README.md
  .github/workflows/publish.yml
  articles/<slug>/index.md
  articles/<slug>/<画像>
```

- 1 つの記事に 1 つのディレクトリを使う。その名前が slug になり、URL は `https://ikili.pro/blog/<slug>/` になる
- slug は、英小文字、数字、`_`、`-` の 12〜50 字にする。書く画面は、日本時間の日付と 6 字で `20261225-a1b2c3` のように作る。手で付けてもよい
- 公開した後は slug を変えない。変えると、前の slug の記事は取り下げになり、新しい slug の記事が別に出る
- ブランチは `main` だけを使う

## frontmatter

`index.md` の先頭に、`---` だけの行で挟んで YAML を書く。

```markdown
---
title: 記事の題名
tags: [技術]
date: 2026-12-25T12:00:00+09:00
published: true
---

本文
```

| 項目 | 書き方 | 空のとき |
| --- | --- | --- |
| `title` | 記事の題名。数や日付だけの題名は `"2026"` のように囲む | 公開できない |
| `tags` | `技術`、`日記` から 1 つ以上 | 公開できない |
| `date` | 公開日。`2026-12-25T12:00:00+09:00` か `2026-12-25` | 公開できない。書く画面では、はじめて「公開する」を押したときに入る |
| `published` | `true` か `false`。引用符は付けない | 下書き |
| `zenn` | `true` のとき、`技術` の記事を Zenn にも出す。引用符は付けない | Zenn に出さない |
| `emoji` | 絵文字 1 つ | `tags` の先頭で決まる（技術 💻、日記 📔） |
| `description` | 記事の説明 | 本文の最初の段落の 120 字まで。段落が無ければ題名 |
| `series` | 続き物の名前。50 字まで。数や日付だけの名前は `"2026"` のように囲む | 続き物にしない |
| `topics` | タグ。`[Minecraft, MOD]` のような文字の並び。5 個まで、それぞれ 50 字まで | 省く |
| `sponsor` | 提供のある記事だけに書く。`name` と、任意の `url`（`http` か `https`） | 省く |

- 「空」は、項目が無いときと、`topics:` のように値が無いときの両方を指す。空のときの値は取り込みで入り、原稿は変わらない
- 本文の最初の段落を探すときは、リストと引用の中、画像だけの段落、URL だけの段落を飛ばす
- `date` は、時差（`+09:00`）まで書く。時差の無い時刻は UTC と読まれ、日本時間より 9 時間遅い時刻になる。`2026-12-25` だけなら、日本時間の 9 時になる
- `date` は表示と並び順に使う。先の日付を書いても、公開は予約されず、すぐに出る
- 表に無い項目は無視する

### シリーズとタグ

`series` に同じ名前を書いた記事が、1 つのシリーズになる。

- 番号は、`date` の古い順に 1 から付く。原稿には書かない。途中の回を取り下げると、後ろの番号が詰まる
- 記事のページは、本文の前に名前と `3 / 10` を出し、開くと全部の回が並ぶ。本文の後の前後の記事も、シリーズの中から選ぶ
- 記事の一覧では、いちばん新しい回の 1 行にまとめる。ほかの回は、検索したときに出る
- シリーズのページ `/blog/series/<名前>/` に、1 回目から並ぶ

`topics` は、サイトでは `#Minecraft` のようなタグとして本文の後に出て、同じタグの記事が並ぶページ `/blog/topics/<名前>/` につながる。
Zenn に出す記事では、Zenn のトピックにもなる。Nostr には送らない。

シリーズもタグも、大文字と小文字、全角と半角、間に入る記号の種類の違いは区別しない（`Next.js` と `next js` は同じになる）。記号があるかどうかと、`+`、`#`、`_` は区別する（`Nextjs` と `Next.js`、`C` と `C++` は別になる）。
名前を変えるとページの URL も変わるので、シリーズの名前は、全部の回で一緒に変える。

## 公開、更新、取り下げ

### clone から行う

1. `git pull` で最新にする。書く画面が、下書きをコミットしていることがある
2. `published` を書き換える。公開するときは `true` にして `date` も書く。取り下げるときは `false` にし、`date` は残す
3. コミットして push する。公開中の記事を直したときも、push すれば更新される

ディレクトリごと消した記事も、取り下げになる。

### コミットメッセージの `[skip ci]`

`[skip ci]` がメッセージにある push では、ワークフローが動かない。
書く画面は、下書きを自動で保存するコミットの本文にこれを書く。1 行目は slug だけにする。

- 動くかどうかは、push した中で最も新しいコミットのメッセージで決まる。公開するコミットには書かない
- 下書きだけを push するときは、本文に `[skip ci]` を書けば、Actions の無料枠を使わずに済む。結果を書くコミットを `[skip ci]` の文字で探すので、`[ci skip]` のような別の書き方は使わない
- `git merge --squash` や `git rebase -i` でまとめると、下書きのコミットの `[skip ci]` がメッセージに入ることがある。push の前に消す

ワークフローは、起動したコミットではなく、その時点の `main` の記事をすべて扱う。
動かなかった push の内容も、次に動いたときに反映される。

## 画像

画像は `index.md` と同じディレクトリに置き、ファイル名だけで参照する。

```markdown
![代替テキスト](a1b2c3d4e5f6.webp)
```

- 使える形式は、JPEG、PNG、WebP、GIF、AVIF である。拡張子ではなく、ファイルの中身で見分ける
- ファイル名は英数字、`_`、`-`、`.` だけにし、`.` で始めない。`./photo.jpg` のようなパスと、ほかのサイトの URL は使えない
- サイトでは、長辺 1,600 px 以下の WebP になり、EXIF、XMP、IPTC（撮影した場所など）が消える。GIF の動きは残る
- サイトに出るのは、公開中の記事の本文から参照している画像だけである
- URL は `https://ikili.pro/img/<元のファイルの SHA-256>.webp` になる。画像を差し替えると URL も変わり、前の画像はサイトから消える

clone から入れた画像は、リポジトリには元のまま残る。書く画面は、縮めて EXIF を消してからコミットする。ただし、動く GIF と動く WebP は縮められないので、5 MB までのものを、EXIF なども含めて元のままコミットする。

## 検査

取り込み（`scripts/import/`）は、`published: true` の記事を検査する。
書く画面も、公開の前に同じ検査（`src/lib/article/article-check.ts`）を行う。
検査に落ちた公開中の記事が 1 本でもあれば、サイト全体のデプロイが止まり、今のサイトがそのまま残る。

| 検査 | 直し方 |
| --- | --- |
| frontmatter の形 | `---` だけの行で挟み、`名前: 値` の行を字下げせずに書く。同じ名前を 2 回書かない |
| frontmatter の値 | 「frontmatter」の表に合わせる |
| slug | 英小文字、数字、`_`、`-` の 12〜50 字にする |
| ファイル | `index.md` は UTF-8 で書く。使っていない画像も含め、記事のディレクトリにあるファイルの名前を「画像」の決まりに合わせる。シンボリックリンクは、ファイルそのものに替える |
| 画像 | 参照先のファイルを同じディレクトリに置き、使える形式にする。読めない画像は入れ直す |
| HTML | [記事の本文の書き方](markdown.md) にあるタグだけを使い、始まりと終わりを揃える。文字として見せるタグは、`` ` `` で囲む |
| 本文の先頭 | 字下げしたコードで始めない。コードは ```` ``` ```` で囲む |
| Zenn（`zenn: true` の「技術」の記事だけ） | 題名を 70 字までにする。`topics` は、それぞれ 18 字までの文字と数字だけにする（`Next.js` は使えない）。メッセージボックスとアコーディオンを入れ子にしない |
| 長さ | Nostr に 1 回で送れる長さにする。日本語でおよそ 2 万字までである。超えたら記事を分ける |

次の 4 つは知らせるだけで、公開は止めない。

- `zenn: true` なのに、種類に「技術」が無い
- 文字か行き先の無いリンク（`[語]()` など）
- 公開中でない記事へのリンク
- 太字にならない `**`（書き方は [記事の本文の書き方](markdown.md#共通の決まり)）

下書きは検査しない。
ただし、次の 2 つは、公開中の記事が打ち間違いで取り下げになるのを防ぐため、取り込みで失敗にする。

- `published` の値が `true` でも `false` でもない（`"true"` や `yes` など）
- frontmatter の形が崩れていて、`published: true` らしい行がある

## 公開される内容

| 場所 | 出る記事 | 内容 | 取り下げたとき |
| --- | --- | --- | --- |
| サイト | `published: true` のすべて | 記事のページ、一覧、RSS、OGP 画像など | ページと、その記事だけが使う画像が消える |
| Nostr | 同じ | kind 30023 の長文の投稿。メッセージボックスは引用に、アコーディオンは太字の題と中身に変わる | 削除の依頼（kind 5）を送る。リレーが投稿を消すとは限らない |
| Zenn | `zenn: true` で、`tags` に `技術` がある記事 | `neverclear86/zenn-contents` の `articles/<slug>.md`。末尾に、サイトの記事へのリンクが付く | ファイルを残し、Zenn の側の `published` を `false` にする |

- 公開中の記事から `zenn: true` を外すか、`tags` から `技術` を外すと、Zenn だけを取り下げる
- 記事のページの「nostr ↗」は、njump にある Nostr の投稿を開く。Nostr への送信はサイトのデプロイの後なので、送信が済むまでは、リンク先に投稿が無い

配信（`scripts/deliver/`）は、どこまで送ったかを記録しない。
Nostr のリレーと zenn-contents に今あるものを読み、公開中の記事と違う所だけを直す。
Nostr では、`r` タグが記事の URL である投稿だけを、Zenn では、末尾にサイトの記事への決まったリンクがあるファイルだけを扱う。
ほかの道具で書いた Nostr の投稿と、手で書いた Zenn の記事は変えない。同じ slug の公開中の記事があるときも上書きせず、Zenn は失敗にし、Nostr は結果の説明に書く。

## 結果の見方とやり直し方

ワークフローは、結果を `site`、`nostr`、`zenn` の 3 つのコミットステータスに書く。
書く先は、`main` をさかのぼって最初の、メッセージに `[skip ci]` の無いコミットである。
書く画面では、記事の公開の結果として出る。GitHub では、コミットの一覧の印から見られる。
`gh` では、次のコマンドで読む。

```sh
gh api repos/neverclear86/lina-articles/commits/<コミットの SHA>/status \
  --jq '.statuses[] | "\(.context) \(.state) \(.description)"'
```

| ステータス | 主な説明 | すること |
| --- | --- | --- |
| `site` が失敗 | `<slug>: <理由>` | 「検査」の表に従って直し、push する |
| | 原稿の履歴に無い記事を消そうとしたので、止めました | 名前の出た記事の原稿が、`lina-articles` の履歴に一度も無い。リポジトリを作り直したときに起きるので、元の履歴を戻す |
| | 途中で止まりました | 説明の先の Actions の記録で、失敗した step を見る |
| | 取り消されたか、時間切れです | やり直す |
| `nostr` が失敗 | 署名役に署名を頼めません | nostr-no-su が動いているかを確かめ、やり直す |
| | リレーの一覧（kind 10002）が読めません、どのリレーも読めません | 時間をおいてやり直す |
| | どのリレーにも出せていない記事、消す依頼が届いていない記事 | Actions の記録で、リレーごとの理由を見る |
| `zenn` が失敗 | zenn-contents を読めず、GitHub に書けず、ほかの変更と重なり | やり直す。続くときは、`ZENN_GITHUB_TOKEN` を確かめる |
| | 手で書いた記事と slug が重なった記事 | どちらかの slug を変えるか、`zenn` を外す |
| `nostr` か `zenn` が成功 | まだ設定されていません | 鍵が無いので送っていない（「準備」の節） |
| 3 つとも成功 | まだ出さない設定です | `publish.yml` の `deploy` が `false` である（同じ節） |

`site` が失敗したときは、Nostr と Zenn にも送らない。
Nostr と Zenn は、片方が失敗しても、もう片方には送る。

やり直すときは、書く画面の「やり直す」を押すか、次のどちらかを行う。
どの実行もすべての記事を揃えるので、何度行っても同じ記事が増えることは無い。

- `lina-articles` の Actions > Publish > Run workflow で起動する
- `[skip ci]` の無い空のコミットを push する（`git commit --allow-empty -m "publish again"`）

## PC で確かめる

公開の前に、手元の clone の `published: true` の記事を取り込んで、サイトを作れる。
このリポジトリの根で、次の順に実行する。

```sh
bun run import:articles --from <lina-articles の clone> --local
bun run build
bun preview
```

- 検査の結果は、記事ごとに標準エラー出力に出る。標準出力には、ワークフローが使う JSON を 1 行出す
- 取り込みは、`src/content/blog/` と `public/img/` を空にしてから書く。どちらも git は無視する。clone は読むだけで変えない。まだコミットしていない直しも取り込む
- `--local` は、画像の URL から `https://ikili.pro` を省き、公開していない画像も手元で見られるようにする。RSS、Nostr、Zenn の画像が切れるので、`--local` で取り込んだものはデプロイも配信もしない

ワークフローと同じ取り込みと配信のコマンドは、`.github/workflows/deploy.yml` にある。
`bun run deliver check` は何も送らず、Nostr と Zenn から取り下げる記事を出す。`bun run deliver run` は実際に送る。

## 準備

1. 非公開のリポジトリ `lina-articles` を作り、`main` に最初のコミットを置く。記事はまだ無くてよい
2. `scripts/articles-repo/setup.sh neverclear86/lina-articles` を実行する。README とワークフロー（`publish.yml`）を置き、記録の保存期間を 400 日にする。`gh` に `workflow` の権限が要る。この 2 つのファイルを直すときは、`scripts/articles-repo/` の側を直して、もう一度実行する
3. 次の表の鍵を登録する。リポジトリの Secrets は `gh secret set <名前> --repo <リポジトリ>` で登録する
4. `scripts/articles-repo/publish.yml` の `deploy` が `true` であることを確かめる。`false` のときは、ビルドまでで止まる。変えたら、手順 2 をもう一度行う

| 置き場所 | 名前 | 中身 |
| --- | --- | --- |
| `lina-articles` の Secrets | `CLOUDFLARE_API_TOKEN` | Cloudflare の「Edit Cloudflare Workers」のテンプレートで、このアカウントだけに作った API トークン |
| 同じ | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare のアカウント ID |
| 同じ | `NOSTR_BUNKER_URL` | nostr-no-su が発行した bunker URL（`bunker://<公開鍵>?relay=…&secret=…`）。kind 30023 と 5 の署名を頼む |
| 同じ | `NOSTR_CLIENT_KEY` | 署名を頼む側の秘密鍵。16 進の小文字 64 桁で、作者の鍵とは別に作る |
| 同じ | `ZENN_GITHUB_TOKEN` | GitHub の fine-grained トークン。`zenn-contents` だけに、Contents: Read and write |
| `lina-blog` の Secrets | `ARTICLES_ACTIONS_TOKEN` | GitHub の fine-grained トークン。`lina-articles` だけに、Actions: Read and write。lina-blog の `main` への push で、公開のワークフローを起動する |
| 書く画面を使う端末のブラウザー | 書く画面の設定で貼る | GitHub の fine-grained トークン。`lina-articles` だけに、Contents: Read and write と Commit statuses: Read-only。端末ごとに分ける |

- GitHub のトークンには期限を付けない。期限が切れると、公開が止まる
- Nostr の 2 つの鍵が両方とも無いときは Nostr に、`ZENN_GITHUB_TOKEN` が無いときは Zenn に、送らずに成功とする
- `ARTICLES_ACTIONS_TOKEN` が無いときは、lina-blog に push しても何も起動しない
