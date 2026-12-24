/**
 * The lines that Mia and Lina say on the stage in Japanese. To reword them, edit only this file
 * (and `lines-en.ts` for the English page). What each field is for is written in `lines-types.ts`.
 */
import type { Script } from "./lines-types";

export const ja: Script = {
  names: { lina: "リナ", mia: "ミア" },
  quote: (name, text) => `${name}「${text}」`,
  wordSpace: "",
  buttons: { ask: "質問する", askMia: "ミアに質問", close: "閉じる" },
  poke: (name) => `${name}に触る`,
  pokeTurn: "。左右の矢印キーで1周回す",
  pace: 46,
  hello: ["お、来たね。", "お、また来たね。"],
  guide: {
    hero: [
      {
        face: "base",
        text: "どうも、動画の合間に秘書もしてあげている、\n天才AI美少女の創好ミアです。",
        short: "どうも、\n天才AI美少女の創好ミアです。",
        re: "自分で言うんだ。",
        reFace: "akire",
        back: { face: "away", text: "……じ、事実なので。" },
      },
      {
        face: "base",
        text: "おかえりなさい。\nリナちゃんなら、ずっとそこに立ってます。",
        re: "座っていい？",
        reFace: "akire",
        back: { face: "base", text: "だめです。" },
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
        text: "LinuxってOSですよ？\n普通、人の名前にします？",
        re: "いい名前でしょ。",
      },
      {
        face: "away",
        text: "技術は、信用してます。\n……本人には言わないでくださいね。",
        re: "聞こえてる。",
        reFace: "akire",
      },
      {
        face: "side",
        text: "部屋の写真は載せてないみたいですね。\n賢明です。",
        re: "探さないで。",
        reFace: "akire",
      },
    ],
    blog: [
      {
        face: "base",
        text: "新しい順に並べてあります。\n上から読めば、最新のリナちゃんです。",
        re: "読んでって。",
        reFace: "joy",
      },
      {
        face: "doubt",
        text: "ところで、Lispの記事が\n1本もないんですけど。",
        re: "カッコ多いし。",
        reFace: "mukure",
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
        text: "農業のほうは4時間半あります。\n人間って、途中で眠くなるんですよね？",
        re: "寝ないで見て。",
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
        text: "これだけ広いなら、猫ちゃんも置けますね。",
        short: "これだけ広いなら、\n猫ちゃんも置けますね。",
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
        text: "お仕事の相談ですか？ どうぞどうぞ。\nお茶は出ません。",
        short: "お仕事の相談ですか？\nどうぞどうぞ。\nお茶は出ません。",
        re: "わたしが淹れるよ。",
        reFace: "joy",
        back: { face: "doubt", text: "……お湯、沸かせます？" },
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
          text: "やめれる？って言いましたよね。",
          short: "やめれる？って\n言いましたよね。",
        },
        { face: "pout", text: "もう案内しませんからね！？" },
        { face: "droop", text: "……案内はします。仕事なので。" },
      ],
    },
  ],
  freeze: [
    {
      q: "動きを止めて",
      a: { face: "base", text: "止めました。\n息も止めてます。" },
    },
    {
      q: "また動いて",
      a: { face: "flat", text: "……ぷは。\n次はもっと早く言ってください。" },
    },
  ],
  note: "席を外しています。\nご用は、舞台の私に。",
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
      { face: "wow", text: "わ、なに！？" },
      { face: "akire", text: "いまビルド中\u200bなんだけど。" },
      { face: "joy", text: "いいねは動画のほうに。" },
      { face: "mukure", text: "叩くのは、サーバーだけにして。" },
      { face: "shiro", text: "……カーネル\u200bパニック。" },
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
    resonite: {
      face: "base",
      text: "最初の1本は、これです。\n途中に「致命的な欠点」って章があります。",
    },
    farm: {
      face: "base",
      text: "4時間半やって、\n題名が「やりたかった」です。過去形です。",
    },
    piet: {
      face: "flat",
      text: "名前を出力するだけで、3時間です。\n終わってください。",
    },
    lt: {
      face: "base",
      text: "2018年の動画です。\nやってることが、今と変わりません。",
    },
    tools: {
      face: "base",
      text: "VR、SNS、言語、作曲、また言語です。\n統一感がないですね。",
    },
    prompt: {
      face: "notice",
      text: "そこ、打てますよ。\nwhoamiとか、lsとか。",
    },
    dm: {
      face: "notice",
      text: "はい、そこです。\n届くのは、リナちゃんのほうですよ。",
      short: "はい、そこです。\n届くのは、\nリナちゃんのほうですよ。",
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
