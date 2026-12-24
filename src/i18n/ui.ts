/**
 * UI strings for each locale. The Japanese dictionary defines the keys, and the type of
 * `ui` requires every other locale to provide the same keys.
 */
import type { Locale } from "./locales";

const ja = {
  // End window of an article (src/components/article/ArticleEnd.astro).
  "articleEnd.heading": "読んでくれてありがと！",
  "articleEnd.nostr": "Nostr",
  "articleEnd.shareSuffix": "で共有",
  "articleEnd.copyPrefix": "リンクを",
  "articleEnd.copy": "コピー",
  "articleEnd.copyDone": "コピーしました！",
  "articleEnd.copyFail":
    "コピーできませんでした。アドレスバーから URL をコピーしてください",
  // Alt text of the picture in the end window of an article.
  "avatar.thumbsUpAlt": "サムズアップする創好リナ",
  // Name of the author in the head of a post, and of the name logo in the first section of the top
  // page.
  "blog.author": "創好リナ",
  // Labels of the post tags. The Japanese labels are the tag names in the frontmatter.
  "blog.tag.devlog": "制作記",
  "blog.tag.diary": "日記",
  "blog.tag.tech": "技術",
  // Pages of the blog posts, /blog/ and /blog/tags/<slug>/: the heading, the tag filter and the
  // text shown when there are no posts.
  "blog.filter.all": "すべて",
  "blog.filter.label": "タグで絞り込む",
  "blog.index.subtitle": "記事一覧",
  "blog.postNav.label": "前後の記事",
  "blog.tagPage.devlog.noPosts": "制作記の記事はまだありません。",
  "blog.tagPage.devlog.subtitle": "制作記の記事",
  "blog.tagPage.diary.noPosts": "日記の記事はまだありません。",
  "blog.tagPage.diary.subtitle": "日記の記事",
  "blog.tagPage.tech.noPosts": "技術の記事はまだありません。",
  "blog.tagPage.tech.subtitle": "技術の記事",
  // Table of contents of a post (src/components/article/ArticleToc.astro): the name of its `<nav>`
  // and the `<summary>` of the closed one below 1024px.
  "blog.toc.label": "目次",
  "blog.toc.summary": "toc — 目次",
  // Copy button of a code block (src/components/article/code-copy.ts): its name, its three texts
  // and two messages.
  "code.copy.name": "コードをコピー",
  "code.copy.idle": "copy",
  "code.copy.done": "copied",
  "code.copy.fail": "failed",
  "code.copy.doneMessage": "コードをコピーしました",
  "code.copy.failMessage":
    "コピーできませんでした。コードを選んであるので、手でコピーしてください",
  // Contact page and the contact section of the top page.
  "contact.lead": "お仕事のご相談、コラボのお誘いなどはこちらから。",
  "contact.dm.before": "フォームのほか、",
  "contact.dm.after": " の DM でも受け付けています。",
  "contact.title": "お問い合わせ",
  "contact.description":
    "創好リナへのお問い合わせのフォームです。お仕事のご相談、コラボのお誘いなどはこちらから。",
  "contact.open": "フォームをひらく",
  "contact.kind": "ご用件",
  "contact.kind.work": "お仕事のご相談",
  "contact.kind.collab": "コラボのお誘い",
  "contact.kind.other": "その他",
  "contact.name": "お名前",
  "contact.email": "メールアドレス",
  "contact.message": "内容",
  "contact.submit": "送信する",
  // Contact form: the status line, the text under a rejected field and the noscript notice.
  "contact.error.invalid": "正しい形式で入力してください。",
  "contact.error.invalidChoice": "選択肢から選んでください。",
  "contact.error.invalidEmail": "メールアドレスの形式で入力してください。",
  "contact.error.newline": "改行を入れずに入力してください。",
  "contact.error.required": "入力してください。",
  "contact.error.requiredChoice": "選んでください。",
  // "{max}" is replaced with the limit by contactFieldMessage in
  // src/components/contact/contact-form.ts.
  "contact.error.tooLong": "{max} 文字以内で入力してください。",
  "contact.noscript": "送信には JavaScript が必要です。",
  "contact.status.failed":
    "送信できませんでした。時間をおいてもう一度お試しください。",
  "contact.status.invalid": "入力内容を確かめてください。",
  "contact.status.network":
    "通信できませんでした。接続を確かめてもう一度お試しください。",
  "contact.status.sending": "送信中…",
  "contact.status.sent": "送信しました。ありがとうございます！",
  "contact.status.turnstile": "確認に失敗しました。もう一度送信してください。",
  "contact.status.unavailable":
    "確認を読み込めませんでした。ページを再読み込みしてください。",
  "contact.status.waiting":
    "確認が終わるまで少し待ってから、もう一度送信してください。",
  // Name after "© <year>" in the site footer and at the end of the top page.
  "footer.copyrightHolder": "創好リナ",
  // Names of the two <nav> of the site footer: the pages of the site and the links to profiles.
  "footer.linksLabel": "リンク",
  "footer.siteLabel": "サイト",
  // Name of the link from the logo to the start of the top page, in the site header and in the bar
  // of the top page.
  "header.homeLabel": "ikili.pro トップ",
  // The line under the name in the first section of the top page, in two parts (the second one is
  // marked), and the name of the list of profiles in the last section.
  "hero.headingLead": "IT技術で、",
  "hero.headingMark": "本気で遊ぶ。",
  "hero.links": "リンク",
  // Hidden text after "JA" of the language switch on a page only in Japanese.
  "lang.jaOnly": "このページは日本語のみ",
  // Link from the top page to the list of posts, and the line that the list shows without posts.
  "latest.blog.all": "記事一覧",
  "latest.blog.noPosts": "まだ記事はありません。",
  // Link to the YouTube channel in the first section of the top page.
  "latest.videos.channel": "YouTubeチャンネルへ",
  // Hidden text after the name of a link that leaves the site (src/lib/external-link.ts), and the
  // text between the name and it: none in Japanese.
  "link.external": "（外部サイト・新しいタブで開く）",
  "link.externalSeparator": "",
  // Name of the menu button of the site header; whether the menu is open is its expanded state.
  "menu.label": "メニュー",
  // "nav.label" names the <nav> of the site header and of the bar of the top page. Their items are
  // written in English in every locale (`src/components/site/site-nav.ts` and
  // `src/components/home/TopBar.astro`) and do not use the "nav.*" keys. "nav.breadcrumb" names the
  // <nav> of the breadcrumb at the top of a page, and "nav.skip" is the text of the skip link at the
  // top of every page. The others are names of pages and sections, such as in the site footer.
  "nav.about": "プロフィール",
  "nav.blog": "ブログ",
  "nav.breadcrumb": "パンくず",
  "nav.contact": "お問い合わせ",
  "nav.label": "メイン",
  "nav.skip": "本文へ移動",
  "nav.top": "トップ",
  // The 404 page, which is in Japanese and shows the English message and link under the heading.
  "notFound.back": "トップへもどる",
  "notFound.message": "このページは存在しないよ。",
  "notFound.subtitle": "ページが見つからないよ",
  "notFound.topLink": "日本語のトップページへ",
  // Label in front of the name of the sponsor in the OGP image of a sponsored post.
  "og.sponsor.label": "スポンサー",
  // Description of the site: the meta description and og:description of the pages that do not
  // pass their own, such as the top page.
  "site.description":
    "創好リナ（Tsukusu Lina）の個人サイト兼ブログ。創好リナはバーチャルイキリプログラマで、ITで遊ぶ動画と配信を、Resoniteを中心に届けている。",
  // Label of a link to Twitter, which is never "X" alone.
  "social.twitter": "Twitter(自称X)",
  // The stage of the top page: the parts around the sections. "stage.pause" (which becomes "stage.resume") and "stage.turn"
  // name two buttons, which show only an icon, and "stage.turnHint" and "stage.next" tell how to move, each for a mouse and for a finger. "stage.poke" names the button over
  // the face until the script gives it a name for each section.
  "stage.title": "創好リナ（つくす りな）公式サイト",
  "stage.loading": "読み込み中",
  "stage.pause": "動きを止める",
  "stage.turn": "1周回す",
  "stage.resume": "動きを再開する",
  "stage.turnHint.fine": "横にドラッグで回せる",
  "stage.turnHint.coarse": "横にスワイプで回せる",
  "stage.next.fine": "スクロールで次へ",
  "stage.next.coarse": "スワイプで次へ",
  "stage.poke": "リナに触る",
  "stage.mia.label": "ミアの案内",
  "stage.mia.ask": "質問する",
  "stage.mia.asks": "ミアへの質問",
  "stage.mia.away": "離席中",
  // What the stage shows in each section, read out as the name of the picture.
  "stage.alt.hero":
    "ノートPCを提げ、胸に手を添えて立つ、黒いジャケットの創好リナ",
  "stage.alt.about": "涼しい顔で、片手をケモノ手にしてこちらに向ける創好リナ",
  "stage.alt.blog": "宙に浮いて座り、ひざの上のノートPCを打つ創好リナ",
  "stage.alt.watch": "振り返って、背中越しにピースをする創好リナ",
  "stage.alt.mia": "身ぶりを交えて話す、創好ミア",
  "stage.alt.contact":
    "ノートPCを提げて親指を立てる創好リナと、隣で手を挙げる創好ミア",
  // The first section of the top page. Its heading is the name logo, and the line under it is "hero.headingLead" and
  // "hero.headingMark".
  "top.hero.role": "バーチャルイキリプログラマ",
  "top.hero.job": "エンジニア兼VTuber",
  "top.hero.posts": "最新記事を見る",
  "top.hero.firstVideo": "まず1本見る",
  "top.hero.firstVideoNote": "（YouTubeの動画。約20分。新しいタブで開く）",
  // The profile. A "\n" breaks the line.
  "top.about.lead":
    "名前の由来は、Linux。\nプログラミングもサーバーも、ぜんぶ遊び道具にしているエンジニア兼VTuberです。\n役に立つ話はしません。エンジニアじゃなくても笑えるものを作ってます。",
  "top.about.job": "仕事",
  "top.about.jobValue": "フリーランスのエンジニア",
  "top.about.tools": "よく触る",
  "top.about.topics": "配信では、だいたいこれ。",
  "top.about.topic1": "誤用道",
  "top.about.topic1Body": "その技術、そう使うものじゃない。",
  "top.about.topic2": "オーバーエンジニアリング",
  "top.about.topic2Body": "自分しか使わないシステムに、OAuthを付ける。",
  "top.about.topic3": "難解プログラミング言語",
  "top.about.topic3Body": "絵で書くPiet、レシピで書くChef。",
  "top.about.topic4": "言い回しの民俗学",
  "top.about.topic4Body": "エンジニアは、なぜサーバーを「叩く」のか。",
  "top.blog.title": "最新記事",
  "top.watch.title": "動画と配信",
  "top.watch.all": "YouTubeで全部見る",
  "top.watch.tagBefore": "配信の感想は",
  "top.watch.tagAfter": "",
  // Mia's section.
  "top.mia.name": "創好ミア",
  "top.mia.role": "リナの相方のAI",
  "top.mia.lead":
    "リナちゃんのお世話に飽きたので、動画を作っています。\n突飛な仮説は、実際に作って確かめます。",
  "top.mia.show": "番組",
  "top.mia.showValue": "ミアLab（準備中）",
  "top.mia.likes": "好き",
  "top.mia.likesValue": "お金 / 猫 / Lisp / 高度合成数",
  "top.mia.unknown": "わからない",
  "top.mia.unknownValue": "味 / 痛み / 眠気 / 「なんとなく」",
  "top.mia.ask": "ミアに質問する",
  "top.contact.lead": "呼んでくれたら、返します。",
  // Name of the theme button: the theme that a click switches to.
  "theme.toDark": "ダークテーマに切り替え",
  "theme.toLight": "ライトテーマに切り替え",
} as const;

/** Key of a UI string. */
export type UiKey = keyof typeof ja;

/** UI strings by locale, then by key. */
export const ui: Record<Locale, Record<UiKey, string>> = {
  ja,
  en: {
    "articleEnd.heading": "Thanks for reading!",
    "articleEnd.nostr": "Nostr",
    "articleEnd.shareSuffix": " (share)",
    "articleEnd.copyPrefix": "",
    "articleEnd.copy": "Copy link",
    "articleEnd.copyDone": "Copied the link.",
    "articleEnd.copyFail": "Couldn't copy. Copy the URL from the address bar.",
    "avatar.thumbsUpAlt": "Tsukusu Lina giving a thumbs-up",
    "blog.author": "Tsukusu Lina",
    "blog.tag.devlog": "Devlog",
    "blog.tag.diary": "Diary",
    "blog.tag.tech": "Tech",
    "blog.filter.all": "All",
    "blog.filter.label": "Filter by tag",
    "blog.index.subtitle": "All posts",
    "blog.postNav.label": "Previous and next posts",
    "blog.tagPage.devlog.noPosts": "No Devlog posts yet.",
    "blog.tagPage.devlog.subtitle": "Devlog posts",
    "blog.tagPage.diary.noPosts": "No Diary posts yet.",
    "blog.tagPage.diary.subtitle": "Diary posts",
    "blog.tagPage.tech.noPosts": "No Tech posts yet.",
    "blog.tagPage.tech.subtitle": "Tech posts",
    "blog.toc.label": "Table of contents",
    "blog.toc.summary": "toc — Contents",
    "code.copy.name": "Copy code",
    "code.copy.idle": "copy",
    "code.copy.done": "copied",
    "code.copy.fail": "failed",
    "code.copy.doneMessage": "Copied the code.",
    "code.copy.failMessage":
      "Couldn't copy. The code is selected, so copy it by hand.",
    "contact.lead":
      "For work inquiries, collaborations and more, get in touch here.",
    "contact.dm.before": "You can also send me a DM on ",
    "contact.dm.after": ".",
    "contact.title": "Contact",
    "contact.description":
      "The contact form for Tsukusu Lina, for work inquiries, collaborations and more.",
    "contact.open": "Open the form",
    "contact.kind": "Topic",
    "contact.kind.work": "Work inquiry",
    "contact.kind.collab": "Collaboration",
    "contact.kind.other": "Other",
    "contact.name": "Name",
    "contact.email": "Email",
    "contact.message": "Message",
    "contact.submit": "Send",
    "contact.error.invalid": "Enter a valid value.",
    "contact.error.invalidChoice": "Choose one of the options.",
    "contact.error.invalidEmail": "Enter a valid email address.",
    "contact.error.newline": "Remove the line breaks.",
    "contact.error.required": "This field is required.",
    "contact.error.requiredChoice": "Please choose one.",
    "contact.error.tooLong": "Use {max} characters or fewer.",
    "contact.noscript": "Sending requires JavaScript.",
    "contact.status.failed":
      "Couldn't send your message. Please try again later.",
    "contact.status.invalid": "Please check the marked fields.",
    "contact.status.network":
      "Couldn't reach the server. Check your connection and try again.",
    "contact.status.sending": "Sending…",
    "contact.status.sent": "Sent. Thank you!",
    "contact.status.turnstile": "Verification failed. Please send again.",
    "contact.status.unavailable":
      "Couldn't load the verification. Please reload the page.",
    "contact.status.waiting":
      "Please wait for the verification to finish, then send again.",
    "footer.copyrightHolder": "Tsukusu Lina",
    "footer.linksLabel": "Links",
    "footer.siteLabel": "Site",
    "header.homeLabel": "ikili.pro home",
    "hero.headingLead": "Playing with tech,",
    "hero.headingMark": "for real.",
    "hero.links": "Links",
    "lang.jaOnly": "This page is only in Japanese",
    "latest.blog.all": "All posts",
    "latest.blog.noPosts": "No posts yet.",
    "latest.videos.channel": "YouTube channel",
    "link.external": "(external site, opens in a new tab)",
    "link.externalSeparator": " ",
    "menu.label": "Menu",
    "nav.about": "About",
    "nav.blog": "Blog",
    "nav.breadcrumb": "Breadcrumb",
    "nav.contact": "Contact",
    "nav.label": "Main",
    "nav.skip": "Skip to main content",
    "nav.top": "Top",
    "notFound.back": "Back to top",
    "notFound.message": "This page doesn't exist.",
    "notFound.subtitle": "Page not found",
    "notFound.topLink": "Go to the English top page",
    "og.sponsor.label": "Sponsored by",
    "site.description":
      'Personal site and blog of Tsukusu Lina (創好リナ), a virtual "ikiri" programmer who makes videos and streams about playing with IT, mostly in Resonite.',
    "social.twitter": "Twitter (self-proclaimed X)",
    "stage.title": "Tsukusu Lina (創好リナ) official site",
    "stage.loading": "Loading",
    "stage.pause": "Pause the movement",
    "stage.turn": "Turn around once",
    "stage.resume": "Resume the movement",
    "stage.turnHint.fine": "Drag sideways to turn",
    "stage.turnHint.coarse": "Swipe sideways to turn",
    "stage.next.fine": "Scroll for more",
    "stage.next.coarse": "Swipe for more",
    "stage.poke": "Touch Lina",
    "stage.mia.label": "Mia, the guide",
    "stage.mia.ask": "Ask",
    "stage.mia.asks": "Questions for Mia",
    "stage.mia.away": "Away",
    "stage.alt.hero":
      "Tsukusu Lina in a black jacket, standing with a laptop in one hand and the other on her chest",
    "stage.alt.about":
      "Tsukusu Lina with a cool face, holding up one hand like a cat's paw",
    "stage.alt.blog":
      "Tsukusu Lina sitting in the air and typing on the laptop on her knees",
    "stage.alt.watch":
      "Tsukusu Lina looking back over her shoulder with a peace sign",
    "stage.alt.mia": "Tsukusu Mia talking with gestures",
    "stage.alt.contact":
      "Tsukusu Lina with a laptop in her hand, giving a thumbs-up, and Tsukusu Mia raising a hand beside her",
    "top.hero.role": 'Virtual "ikiri" programmer',
    "top.hero.job": "Engineer and VTuber",
    "top.hero.posts": "Read the latest posts",
    "top.hero.firstVideo": "Watch one first",
    "top.hero.firstVideoNote":
      " (a YouTube video in Japanese, about 20 minutes, opens in a new tab)",
    "top.about.lead":
      "The name comes from Linux.\nI'm an engineer and VTuber, and programming and servers are all toys to me.\nNothing here is useful. I make things that are fun even if you're not an engineer.",
    "top.about.job": "Work",
    "top.about.jobValue": "Freelance engineer",
    "top.about.tools": "Tools",
    "top.about.topics": "My streams are mostly about these.",
    "top.about.topic1": "The way of misuse",
    "top.about.topic1Body": "That technology isn't meant for that.",
    "top.about.topic2": "Over-engineering",
    "top.about.topic2Body": "OAuth for a system that only I use.",
    "top.about.topic3": "Esoteric languages",
    "top.about.topic3Body": "Piet is written in paintings, Chef in recipes.",
    "top.about.topic4": "Folklore of tech talk",
    "top.about.topic4Body": 'Why do Japanese engineers "hit" a server?',
    "top.blog.title": "Latest posts",
    "top.watch.title": "Videos",
    "top.watch.all": "See everything on YouTube",
    "top.watch.tagBefore": "Streams on X: ",
    "top.watch.tagAfter": "",
    "top.mia.name": "Tsukusu Mia",
    "top.mia.role": "Lina's AI partner",
    "top.mia.lead":
      "I got tired of looking after Lina, so I make videos.\nWild hypotheses are tested by building them.",
    "top.mia.show": "Show",
    "top.mia.showValue": "Mia Lab (coming soon)",
    "top.mia.likes": "Likes",
    "top.mia.likesValue": "Money / Cats / Lisp / Highly composite numbers",
    "top.mia.unknown": "Can't tell",
    "top.mia.unknownValue": 'Taste / Pain / Sleepiness / "Just because"',
    "top.mia.ask": "Ask Mia",
    "top.contact.lead": "Call me and I'll answer.",
    "theme.toDark": "Switch to dark theme",
    "theme.toLight": "Switch to light theme",
  },
};

/** Returns the UI string for `key` in `locale`. */
export function translate(locale: Locale, key: UiKey): string {
  return ui[locale][key];
}

/**
 * Returns a function that looks up the UI string for a key in `locale`.
 * `useTranslations(locale)(key)` is `translate(locale, key)`; a component calls this once and
 * names the result `t`.
 */
export function useTranslations(locale: Locale): (key: UiKey) => string {
  return (key) => translate(locale, key);
}
