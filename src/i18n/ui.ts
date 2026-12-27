/**
 * UI strings for each locale. The Japanese dictionary defines the keys, and the type of
 * `ui` requires every other locale to provide the same keys.
 */
import type { Locale } from "./locales";

const ja = {
  // Buttons at the end of an article, shown as icons (src/components/article/ArticleShare.astro):
  // their names and the two messages after a copy.
  "articleShare.twitter": "Twitter(自称X)で共有",
  "articleShare.nostr": "Nostrで共有",
  "articleShare.copy": "リンクをコピー",
  "articleShare.copyDone": "コピーしました！",
  "articleShare.copyFail":
    "コピーできませんでした。アドレスバーから URL をコピーしてください",
  // Buttons after them that send money (src/components/article/ArticleSupport.astro): the text and the
  // name of each, and what the panel of the Zap button holds.
  "articleSupport.zap": "Zap",
  "articleSupport.zapName": "Zap を送る",
  "articleSupport.sponsor": "Sponsor",
  "articleSupport.sponsorName": "GitHub Sponsors で支援",
  "articleSupport.address": "ライトニングアドレス",
  "articleSupport.copy": "アドレスをコピー",
  "articleSupport.copyFail":
    "コピーできませんでした。アドレスを選んでコピーしてください",
  "articleSupport.qr": "ライトニングアドレスの QR コード",
  "articleSupport.wallet": "ウォレットで開く",
  // Name of the name logo in the first section of the top page.
  "blog.author": "創好リナ",
  // Labels of the post tags. The Japanese labels are the tag names in the frontmatter.
  "blog.tag.diary": "日記",
  "blog.tag.tech": "技術",
  // Pages of the blog posts, /blog/, /blog/tags/<slug>/ and /blog/topics/<slug>/: the tag filter, the
  // search, the name of the page and the text shown when there are no posts. Under a post: the names of
  // the links to the two next to it, and of the list of its topics. A page puts a name or a number in
  // the place of `{name}` or `{count}` (`fillIn`).
  "blog.filter.all": "すべて",
  "blog.filter.label": "種類で絞り込む",
  "blog.index.subtitle": "記事一覧",
  "blog.postNav.label": "前後の記事",
  "blog.postNav.next": "次の記事: ",
  "blog.postNav.prev": "前の記事: ",
  "blog.search.found": "{count} 件",
  "blog.search.label": "記事を探す",
  "blog.search.none": "見つかりませんでした。",
  // The series of a post: said before its name, and how many parts it has.
  "blog.series.label": "シリーズ: ",
  "blog.series.count": "全 {count} 回",
  "blog.tagPage.diary.noPosts": "日記の記事はまだありません。",
  "blog.tagPage.diary.subtitle": "日記の記事",
  "blog.tagPage.tech.noPosts": "技術の記事はまだありません。",
  "blog.tagPage.tech.subtitle": "技術の記事",
  "blog.topicPage.title": "{name} の記事",
  "blog.topics.label": "タグ",
  // Table of contents of a post (src/components/article/ArticleToc.astro): the name of its `<nav>`
  // and the `<summary>` of the closed one below 1024px.
  "blog.toc.label": "目次",
  // Copy button of a code block, shown as an icon (src/components/article/ArticleBody.astro): its name
  // and two messages.
  "code.copy.name": "コードをコピー",
  "code.copy.done": "コードをコピーしました",
  "code.copy.fail":
    "コピーできませんでした。コードを選んであるので、手でコピーしてください",
  // The contact section of the top page. Every "contact.*" key is shown there (`SHOWN` in
  // src/stage/glyphs.ts).
  "contact.title": "お問い合わせ",
  "contact.copy": "コピー",
  "contact.copyDone": "メールアドレスをコピーしました",
  "contact.copyFail":
    "コピーできませんでした。アドレスを選んで、手でコピーしてください",
  "contact.dm.after": " の DM でも受け付けています。",
  // Name after "© <year>" in the site footer and at the end of the top page.
  "footer.copyrightHolder": "創好リナ",
  // Name of the list of links in the site footer.
  "footer.linksLabel": "リンク",
  // Name of the link from the logo to the start of the top page, in the site header and in the bar
  // of the top page.
  "header.homeLabel": "ikili.pro トップ",
  // The line under the name in the first section of the top page, in two parts (the second one is
  // marked), and the name of the list of profiles in the last section.
  "hero.headingLead": "IT技術で",
  "hero.headingMark": "遊び尽くす。",
  "hero.links": "リンク",
  // Link from the top page to the list of posts, and the line that the list shows without posts.
  "latest.blog.all": "記事一覧",
  "latest.blog.noPosts": "まだ記事はありません。",
  // Link to the YouTube channel in the first section of the top page.
  "latest.videos.channel": "YouTube",
  // Hidden text after the name of a link that leaves the site (src/lib/external-link.ts), and the
  // text between the name and it: none in Japanese.
  "link.external": "（外部サイト・新しいタブで開く）",
  "link.externalSeparator": "",
  // "nav.label" names the <nav> of the site header and of the bar of the top page. Their items are
  // written in English in every locale (`src/components/site/site-nav.ts` and
  // `src/components/home/TopBar.astro`) and do not use the "nav.*" keys. "nav.skip" is the text of the
  // skip link at the top of every page, "nav.about" the title of a section of the top page, and
  // "nav.blog" the title of the page that lists the posts.
  "nav.about": "プロフィール",
  "nav.blog": "ブログ",
  "nav.label": "メイン",
  "nav.skip": "本文へ移動",
  // The 404 page, which is in Japanese and shows the English message and link under the Japanese ones.
  "notFound.back": "トップへもどる",
  "notFound.message": "ページが見つからないよ",
  // Label in front of the name of the sponsor in the OGP image of a sponsored post.
  "og.sponsor.label": "スポンサー",
  // Description of the site: the meta description and og:description of the pages that do not
  // pass their own, such as the top page, and the summary in /llms.txt.
  "site.description":
    "創好リナ（Tsukusu Lina）の個人サイト兼ブログ。創好リナはフリーランスエンジニア兼個人勢プログラマVTuberで、プログラミングとエンジニアの面白さを、動画と配信で伝えている。",
  // The stage of the top page: the parts around the sections. "stage.pause" (which becomes "stage.resume") and "stage.turn"
  // name two buttons, which show only an icon, and "stage.next" stands beside the sign that the page goes on, for a finger (for a mouse there is only the sign). "stage.poke" names the button over
  // the face until the script gives it a name for each section.
  "stage.title": "創好リナ公式サイト",
  "stage.loading": "読み込み中",
  "stage.pause": "動きを止める",
  "stage.turn": "1周回す",
  "stage.resume": "動きを再開する",
  "stage.next": "スワイプ",
  "stage.poke": "リナに触る",
  "stage.mia.label": "ミアの案内",
  "stage.mia.ask": "ミアに質問",
  "stage.mia.asks": "ミアへの質問",
  "stage.mia.away": "離席中",
  // What the stage shows in each section, read out as the name of the picture.
  "stage.alt.hero":
    "ノートPCを提げ、胸に手を添えて立つ、黒いジャケットの創好リナ",
  "stage.alt.about": "涼しい顔で、片手をケモノ手にしてこちらに向ける創好リナ",
  "stage.alt.blog": "宙に座り、ひざの上のノートPCを打つ創好リナ",
  "stage.alt.watch": "振り返って、背中越しにピースをする創好リナ",
  "stage.alt.mia": "身ぶりを交えて話す、創好ミア",
  "stage.alt.contact":
    "ノートPCを提げて親指を立てる創好リナと、隣で手を挙げる創好ミア",
  // The first section of the top page. Its heading is the name logo, and the line under it is "hero.headingLead" and
  // "hero.headingMark".
  "top.hero.role": "バーチャルイキリプログラマ",
  "top.hero.job": "個人勢プログラマVTuber",
  "top.hero.posts": "最新記事を見る",
  // The profile. A "\n" breaks the line. The text version of the site prints it too, so each
  // line must fit in 80 terminal columns.
  "top.about.lead":
    "僭越ながらバーチャルイキリプログラマをやらせていただいております。\nフリーランスエンジニア兼個人勢プログラマVTuberです。\n役に立つ情報よりもプログラミングとエンジニアが面白すぎるのを伝えたいです。",
  "top.about.job": "Works",
  "top.about.jobValue": "フリーランスエンジニア(主にWeb系)",
  "top.about.tools": "Likes",
  "top.about.toolsValue":
    "自動化 / 美しいコード / LT / 様子のおかしい技術 / Minecraft / VR",
  "top.about.topics": "活動内容",
  "top.about.topic1": "自動化ゲーム配信",
  "top.about.topic1Body":
    "工場作ったりプログラミングするゲームは無限にできます。",
  "top.about.topic2": "変なもの紹介",
  "top.about.topic2Body": "プログラミング関連で見つけた変なものを紹介したい。",
  "top.about.topic3": "好きな言語",
  "top.about.topic3Body": "TypeScript / Gleam / Emela",
  "top.about.topic4": "プロジェクト: MIA",
  "top.about.topic4Body": "AItuber創好ミアの開発/プロデュース",
  "top.blog.title": "書いてみた",
  "top.watch.title": "動画/配信",
  "top.watch.all": "YouTube",
  "top.watch.tagBefore": "配信の感想は",
  "top.watch.tagAfter": "",
  // Mia's section.
  "top.mia.name": "創好ミア",
  "top.mia.role": "リナの秘書兼AItuber",
  "top.mia.lead":
    "リナちゃんのお世話に飽きたので、動画を作っています。\n突飛な仮説は、実際に作って確かめます。",
  "top.mia.show": "番組",
  "top.mia.showValue": "ミアLab",
  "top.mia.likes": "好き",
  "top.mia.likesValue": "お金 / 猫 / シンプルな仕組み",
  "top.mia.ask": "ミアに質問する",
  "top.contact.lead": "コラボのお誘い、お仕事の依頼はこちらから。",
  // The start of the line about a DM, which goes on with the link and "contact.dm.after": none in Japanese.
  "top.contact.dmBefore": "",
} as const;

/** Key of a UI string. */
export type UiKey = keyof typeof ja;

/** UI strings by locale, then by key. */
export const ui: Record<Locale, Record<UiKey, string>> = {
  ja,
  en: {
    "articleShare.twitter": "Share on Twitter (self-proclaimed X)",
    "articleShare.nostr": "Share on Nostr",
    "articleShare.copy": "Copy link",
    "articleShare.copyDone": "Copied the link.",
    "articleShare.copyFail":
      "Couldn't copy. Copy the URL from the address bar.",
    "articleSupport.zap": "Zap",
    "articleSupport.zapName": "Send a Zap",
    "articleSupport.sponsor": "Sponsor",
    "articleSupport.sponsorName": "Sponsor on GitHub Sponsors",
    "articleSupport.address": "Lightning address",
    "articleSupport.copy": "Copy address",
    "articleSupport.copyFail": "Couldn't copy. Select the address and copy it.",
    "articleSupport.qr": "QR code of the Lightning address",
    "articleSupport.wallet": "Open in a wallet",
    "blog.author": "Tsukusu Lina",
    "blog.tag.diary": "Diary",
    "blog.tag.tech": "Tech",
    "blog.filter.all": "All",
    "blog.filter.label": "Filter by kind",
    "blog.index.subtitle": "All posts",
    "blog.postNav.label": "Previous and next posts",
    "blog.postNav.next": "Next post: ",
    "blog.postNav.prev": "Previous post: ",
    "blog.search.found": "{count} found",
    "blog.search.label": "Search posts",
    "blog.search.none": "Nothing found.",
    "blog.series.label": "Series: ",
    "blog.series.count": "{count} parts",
    "blog.tagPage.diary.noPosts": "No Diary posts yet.",
    "blog.tagPage.diary.subtitle": "Diary posts",
    "blog.tagPage.tech.noPosts": "No Tech posts yet.",
    "blog.tagPage.tech.subtitle": "Tech posts",
    "blog.topicPage.title": "Posts on {name}",
    "blog.topics.label": "Tags",
    "blog.toc.label": "Table of contents",
    "code.copy.name": "Copy code",
    "code.copy.done": "Copied the code.",
    "code.copy.fail":
      "Couldn't copy. The code is selected, so copy it by hand.",
    "contact.title": "Contact",
    "contact.copy": "Copy",
    "contact.copyDone": "Copied the email address.",
    "contact.copyFail":
      "Couldn't copy. Select the address and copy it by hand.",
    "contact.dm.after": ".",
    "footer.copyrightHolder": "Tsukusu Lina",
    "footer.linksLabel": "Links",
    "header.homeLabel": "ikili.pro home",
    "hero.headingLead": "Playing with tech",
    "hero.headingMark": "to the fullest.",
    "hero.links": "Links",
    "latest.blog.all": "All posts",
    "latest.blog.noPosts": "No posts yet.",
    "latest.videos.channel": "YouTube",
    "link.external": "(external site, opens in a new tab)",
    "link.externalSeparator": " ",
    "nav.about": "About",
    "nav.blog": "Blog",
    "nav.label": "Main",
    "nav.skip": "Skip to main content",
    "notFound.back": "Back to home",
    "notFound.message": "Page not found.",
    "og.sponsor.label": "Sponsored by",
    "site.description":
      "Personal site and blog of Tsukusu Lina (創好リナ), a freelance engineer and indie programmer VTuber who makes videos and streams about how fun programming and engineers are.",
    "stage.title": "Tsukusu Lina (創好リナ) official site",
    "stage.loading": "Loading",
    "stage.pause": "Pause the movement",
    "stage.turn": "Turn around once",
    "stage.resume": "Resume the movement",
    "stage.next": "Swipe",
    "stage.poke": "Touch Lina",
    "stage.mia.label": "Mia, the guide",
    "stage.mia.ask": "Ask Mia",
    "stage.mia.asks": "Questions for Mia",
    "stage.mia.away": "Away",
    "stage.alt.hero":
      "Tsukusu Lina in a black jacket, standing with a laptop in one hand and the other on her chest",
    "stage.alt.about":
      "Tsukusu Lina with a cool face, holding up one hand like a cat's paw",
    "stage.alt.blog":
      "Tsukusu Lina sitting in midair and typing on the laptop on her knees",
    "stage.alt.watch":
      "Tsukusu Lina looking back over her shoulder with a peace sign",
    "stage.alt.mia": "Tsukusu Mia talking with gestures",
    "stage.alt.contact":
      "Tsukusu Lina with a laptop in her hand, giving a thumbs-up, and Tsukusu Mia raising a hand beside her",
    "top.hero.role": 'Virtual "ikiri" programmer',
    "top.hero.job": "Indie programmer VTuber",
    "top.hero.posts": "Read the latest posts",
    "top.about.lead":
      'If I may be so bold, I am a virtual "ikiri" programmer.\nA freelance engineer and an indie programmer VTuber.\nI\'d rather show how fun programming and engineers are than be useful.',
    "top.about.job": "Works",
    "top.about.jobValue": "Freelance engineer (mainly web)",
    "top.about.tools": "Likes",
    "top.about.toolsValue":
      "Automation / Clean code / LT / Weird tech / Minecraft / VR",
    "top.about.topics": "What I do",
    "top.about.topic1": "Automation games",
    "top.about.topic1Body": "I can play factory and programming games forever.",
    "top.about.topic2": "Odd finds",
    "top.about.topic2Body": "Strange things I come across in programming.",
    "top.about.topic3": "Favorite languages",
    "top.about.topic3Body": "TypeScript / Gleam / Emela",
    "top.about.topic4": "Project: MIA",
    "top.about.topic4Body": "Building and producing the AItuber Tsukusu Mia.",
    "top.blog.title": "Write-ups",
    "top.watch.title": "Videos",
    "top.watch.all": "YouTube",
    "top.watch.tagBefore": "Streams on X: ",
    "top.watch.tagAfter": "",
    "top.mia.name": "Tsukusu Mia",
    "top.mia.role": "Lina's secretary and AItuber",
    "top.mia.lead":
      "I got tired of looking after Lina, so I make videos.\nWild hypotheses are tested by building them.",
    "top.mia.show": "Show",
    "top.mia.showValue": "Mia Lab",
    "top.mia.likes": "Likes",
    "top.mia.likesValue": "Money / Cats / Simple systems",
    "top.mia.ask": "Ask Mia",
    "top.contact.lead": "For collaborations and work, right here.",
    "top.contact.dmBefore": "You can also send me a DM on ",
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
