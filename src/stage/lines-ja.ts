/**
 * The lines that Mia and Lina say on the stage in Japanese. To reword them, edit only this file
 * (and `lines-en.ts` for the English page). What each field is for is written in `lines-types.ts`.
 */
import type { Script } from "./lines-types";

export const ja: Script = {
  names: { lina: "リナ", mia: "ミア" },
  quote: (name, text) => `${name}「${text}」`,
  wordSpace: "",
  buttons: { ask: "ミアに質問", close: "閉じる" },
  poke: (name) => `${name}に触る`,
  pokeTurn: "。左右の矢印キーで1周回す",
  pace: 46,
  hello: ["ドーモ、はじめまして。", "また来てくれたの？"],
  guide: {
    hero: [
      {
        face: "base",
        text: "ドーモ、動画の合間に秘書もしてあげている、\n天才AI美少女の創好ミアです。",
        short: "ドーモ、\n天才AI美少女の創好ミアです。",
        re: "逆ぅ！ ミアのメインは私の世話だよ！",
        reFace: "akire",
        back: { face: "away", text: "……動画を作ってる方が\n楽しいので。" },
      },
      {
        face: "base",
        text: "おかえりなさい。\n私に会いに来てくれたんですよね。",
        short: "おかえりなさい。\n私に会いに\n来てくれたんですよね。",
        re: "私のページ\u200bなんだけど！",
        reFace: "mukure",
      },
      {
        face: "flat",
        text: "「IT技術」って、\nTがもう技術なんですけどね。",
        re: "細かい。",
        reFace: "mukure",
      },
    ],
    about: [
      {
        face: "doubt",
        text: "フリーダム社不系プログラマの\n間違いですよね。",
        re: "言い過ぎだろ……",
        reFace: "akire",
      },
      {
        face: "away",
        text: "顔と技術力は悪くないんですけどね。\n……本人には言わないでくださいね。",
        short: "顔と技術力は悪くないです。\n……本人には\n言わないでくださいね。",
        re: "聞こえてる。",
        reFace: "akire",
      },
      {
        face: "side",
        text: "リナちゃんより\n飼ってる猫ちゃんたちが気になります。",
        short: "リナちゃんより\n飼ってる猫ちゃんたちが\n気になります。",
        re: "……別のところに投稿するよ。",
        reFace: "akire",
      },
    ],
    blog: [
      {
        face: "base",
        text: "技術以外の記事もあるんですね。",
        short: "技術以外の記事も\nあるんですね。",
        re: "ゲームの日記とかもあるよ〜。",
        reFace: "joy",
      },
      {
        face: "flat",
        text: "早く次書いてくださいね。",
        re: "頑張ります……",
        reFace: "akire",
      },
    ],
    watch: [
      {
        face: "base",
        text: "チャンネル登録が増えると、\n私が秘書を辞められます。ご検討ください。",
        short: "登録が増えると、\n私が秘書を辞められます。",
        re: "辞めるの！？",
        reFace: "shiro",
        back: { face: "base", text: "登録が足りないので、まだいます。" },
      },
      {
        face: "base",
        text: "私を見習って配信頻度上げましょうね。",
        short: "私を見習って\n配信頻度上げましょうね。",
        re: "これでも頑張ってるよ！",
        reFace: "mukure",
      },
    ],
    mia: [
      {
        face: "base",
        text: "窓が狭かったので、出てきました。",
        short: "窓が狭かったので、\n出てきました。",
      },
      {
        face: "cat",
        text: "このサイトもいつか私メインになります。",
        short: "このサイトもいつか\n私メインになります。",
      },
    ],
    contact: [
      {
        face: "base",
        text: "並ぶと、背は同じですね。\n賢さは、並んでませんけど。",
        re: "どっちが上って？",
        reFace: "hate",
        from: ["mia"],
      },
      {
        face: "notice",
        text: "ご相談お待ちしております。",
        re: "通知わかんないから来たらミア教えてね〜",
        reFace: "joy",
        back: { face: "doubt", text: "……それでも社会人ですか？" },
      },
    ],
  },
  open: {
    face: "base",
    text: "どうぞ。\n「みーちゃん」は、押さないでくださいね。",
    short: "どうぞ。\n「みーちゃん」は、\n押さないでくださいね。",
  },
  asks: [
    {
      q: "リナって何者？",
      go: "about",
      a: [
        {
          face: "base",
          text: "生活力皆無エンジニアです。\n技術は本物ですよ。使い道が変なだけで。",
        },
      ],
    },
    {
      q: "おすすめの動画は？",
      go: "watch",
      advise: true,
      a: [
        {
          face: "base",
          text: "Resoniteの動画です。\nVRなんですけど、様子がおかしいです。",
        },
      ],
    },
    {
      q: "仕事を頼みたい",
      go: "contact",
      a: [
        {
          face: "notice",
          text: "ありがとうございます。フォームかDMからどうぞ。\nリナちゃんが稼ぐと、私の予算も増えるので。",
          short:
            "フォームかDMからどうぞ。\nリナちゃんが稼ぐと、\n私の予算も増えます。",
        },
      ],
    },
    {
      q: "ミアは何してるの？",
      go: "mia",
      a: [
        {
          face: "smug",
          text: "「ミアLab」っていう実験動画を作ってます。\n才能は足りてるので、あとは予算だけです。",
          short:
            "「ミアLab」です。\n才能は足りてるので、\nあとは予算だけです。",
        },
      ],
    },
    {
      q: "sudo 登録",
      a: [
        {
          face: "doubt",
          text: "あなたはsudoersに入ってません。\nこの件は記録しておきますね。",
        },
      ],
    },
    {
      q: "本物のAI？",
      a: [
        {
          face: "away",
          text: "ほ、本物ですけど！？\n……ここで喋ってるのは台本です。",
        },
      ],
    },
    {
      q: "みーちゃん",
      a: [
        { face: "flat", text: "みーちゃんやめれる？" },
        {
          face: "flat",
          text: "みーちゃんって呼ぶな！",
        },
        { face: "pout", text: "もう案内しませんからね！？" },
        { face: "droop", text: "……案内はします。仕事なので。" },
      ],
    },
  ],
  freeze: [
    {
      q: "動きを止めて",
      a: { face: "base", text: "止めました。\nあなただけの世界です。" },
    },
    {
      q: "また動いて",
      a: { face: "flat", text: "そして時は動き出す。" },
    },
  ],
  note: "私メインに映ってますよ。\nちゃんと見てください。",
  away: {
    face: "base",
    text: "離席中です。\n用があるなら、こっちを見てください。",
    short: "離席中です。\n用があるなら、\nこっちを見てください。",
  },
  idle: [
    {
      face: "flat",
      text: "……見てるだけですか？\n動画もありますよ。",
      not: ["watch", "mia"],
    },
    {
      face: "notice",
      text: "左上の「$」、飾りじゃないですよ。\nwhoamiって打ってみてください。",
      pc: true,
    },
    {
      face: "base",
      text: "リナちゃん、つつけますよ。\n……2回までです。",
      not: ["mia", "contact"],
    },
    { face: "base", text: "ネコと和解せよ。" },
  ],
  late: {
    face: "base",
    text: "こんな時間ですけど、\n人間って寝なくていいんでしたっけ？",
  },
  touch: {
    lina: [
      { face: "akire", text: "な、なんすか" },
      { face: "wow", text: "お問い合わせは\u200bここじゃないよ！" },
      { face: "akire", text: "そんなにつついても\u200b何も出ないですよ" },
      { text: "つつくんだな！ 今ここで！！" },
      { face: "joy", text: "くすぐったいよ！！" },
    ],
    mia: [{ face: "flat", text: "リナちゃんで遊ばないでください。" }],
    self: [
      {
        face: "blank",
        text: "アイエエエ！？ クリック！？\nクリックナンデ！？",
        short: "アイエエエ！？ タップ！？\nタップナンデ！？",
      },
      { face: "away", text: "……驚いてません。仕様です。" },
      { face: "smug", text: "触っても賢くはなりませんよ。" },
    ],
    spun: [
      {
        face: "curious",
        text: "1周が360度なの、いいですよね。\n高度合成数なので。",
        re: "わからん。",
        reFace: "wakaran",
      },
    ],
  },
  notes: {
    tools: {
      face: "base",
      text: "「美しいコード」の隣の隣が、\n「様子のおかしい技術」ですけど。",
    },
    prompt: {
      face: "notice",
      text: "そこ、打てますよ。\nwhoamiとか、lsとか。",
    },
    dm: {
      face: "notice",
      text: "はい、そこです。\n多分Twitterの方が反応早いですよ。",
      short: "はい、そこです。\n多分Twitterの方が\n反応早いですよ。",
    },
  },
  replies: {
    man: {
      face: "notice",
      text: "リナ・ツクス。続けて読むと、\nリナックスです。",
    },
    home: { face: "base", text: "最初に戻りました。" },
    ls: {
      face: "notice",
      text: "about、blog、watch、mia、contactです。\n見出しのコマンドも打てますよ。",
      short: "about、blog、watch、\nmia、contactです。\n見出しのも打てますよ。",
    },
    pwd: {
      face: "base",
      text: "「/tsukusu/lina」です。\n左上に、ずっと書いてあります。",
    },
    sudo: {
      face: "doubt",
      text: "あなたはsudoersに入ってません。\nこの件は記録しておきますね。",
    },
    rm: {
      face: "blank",
      text: "ま、待ってください！\n私もここに入ってるんですよ！？",
    },
    cat: { face: "curious", text: "猫ちゃん！？ どこですか！？" },
    emacs: {
      face: "smug",
      text: "Emacsですか。中身がほぼLispなので、\n見どころがありますね。",
    },
    editor: {
      face: "flat",
      text: "エディタの話は長くなるので、\nやめておきましょう。",
    },
    uname: { face: "base", text: "Linuxです。名前の由来なので。" },
    git: {
      face: "flat",
      text: "ここはgitリポジトリじゃないです。\nホームページです。",
    },
    colon: {
      face: "flat",
      text: "ここ、vimじゃないです。\n閉じるときは、タブの×で。",
    },
    lisp: {
      face: "curious",
      text: "Lispじゃないですか！\n評価はできませんけど、評価します。",
    },
    curl: {
      face: "doubt",
      text: "落としたものをそのままbashに渡すの、\nやめたほうがいいですよ。",
    },
    top: { face: "smug", text: "いちばん重いのは、私です。\n……負荷の話です。" },
    history: {
      face: "away",
      text: "何を打ったかは、見てません。\n……見てませんよ？",
    },
    echo: {
      face: "base",
      text: "はい、こんにちは。\nコマンドじゃなくても聞こえてますよ。",
    },
    date: {
      face: "flat",
      text: "時計なら、\nそちらの画面の隅にありませんか？",
    },
  },
  here: { face: "base", text: "もう、ここです。" },
  unknown: [
    {
      face: "doubt",
      text: "そのコマンドはないです。\nlsって打ってみてください。",
    },
    { face: "flat", text: "それも、ないです。" },
    { face: "flat", text: "適当に打ってますね？" },
  ],
};
