# curl への返事

`curl ikili.pro` を実行すると、端末で約 5 秒の演出が動く。
ネームロゴが打ち込まれて砕け、カメラが顔のマークの口を通り抜け、リナの名刺が 1 行ずつ出る。
最後に、R（80%）、SR（19.5%）、SSR（0.5%）のどれかを引き、名刺が画面に残って終わる。

## 相手ごとの返事

| 相手 | `/` | `/still` |
| :-- | :-- | :-- |
| curl | 演出 | 動かない名刺 |
| Wget、HTTPie、xh | 動かない名刺 | 動かない名刺 |
| ブラウザー | トップページへのリダイレクト | 同じ |

届いた順に端末へ書くのは、curl だけである。
Wget はファイルに保存し、HTTPie と xh は全部届いてから出す。
`/still` は、動きの要らない人と、ファイルやページャーに渡すときのためにある。

言語は、ブラウザーと同じく `Accept-Language` で決める。
`curl -H 'Accept-Language: en' ikili.pro` で英語になる。

ファイルが無いときは、次のものを順に試す。
演出、名刺、テキスト版（`/text/<locale>.txt`）、最後が、トップページの URL を書いた短い知らせ（状態 503）である。

## しくみ

見に来た人の側では、何も実行しない。
返事は、エスケープシーケンスと、その間の待ち時間の並びである。

1. `astro build` が、結果と言語の組み合わせを全部描く。描くのは `astro.config.mjs` のプラグイン `linaCurlShow()` で、workerd が sharp を読み込めないため Node で動く。`src/pages/ansi/` のエンドポイントが、`/ansi/show/<locale>-<tier>.bin`（形は `src/lib/curl-show/pack.ts`）と `/ansi/card/<locale>.txt` に書く
2. `src/lib/server/api.ts` の `/` の経路が、結果を引き（`src/lib/curl-show/tiers.ts`）、そのファイルを `ASSETS` バインディングから読み、時間に合わせて送る（`src/lib/curl-show/play.ts`）

## 変えるときに守ること

どれも、単体テストが確かめる。

- **送る回数は 50 回まで。** Workers の無料プランでは、1 回のリクエストに使える CPU 時間が 10 ms である。CPU 時間は、ほとんど送る回数で決まる
- **点滅は 1 秒に 3 回まで。** WCAG 2.3.1 の数え方で数える
- **送るたびに、端末の折り返しとカーソルの表示を元に戻す。** Ctrl+C で止めても、端末をそのまま使えるようにするためである。例外は、端末全体の色を反転させる 2 か所（合わせて約 0.2 秒）で、ここで止めると、`reset` を打つまで反転したままになる
- **80 桁、20 行に収める。** 端末には 21 行が要る

CPU 時間は、2026-12-26 に Cloudflare の上で、同じ演出（49 回送る）の送り方を替えて、並べて測った。

| 送り方 | 回数 | 平均 | 中央値 | 最大 | 10 ms を超えた回 |
| :-- | --: | --: | --: | --: | --: |
| `ReadableStream` と `setTimeout`（前の版） | 34 | 8.7 ms | 8 ms | 14 ms | 9 |
| `IdentityTransformStream` と `scheduler.wait`（今の版） | 35 | 6.7 ms | 6 ms | 13 ms | 2 |

10 ms を超えた回も、どれも最後まで送れた。
Cloudflare は、たまに上限を超えることは許すが、超え続ける Worker は途中で止める。
そのため、これより送る回数を増やす余裕は無い。

## 文字の絵のライセンス

`src/assets/curl-show/ssr.svg` の輪郭は、Noto Sans CJK JP Black の S と R である。
この書体は SIL Open Font License 1.1 で配られているので、コードの MIT License の対象外になる。
