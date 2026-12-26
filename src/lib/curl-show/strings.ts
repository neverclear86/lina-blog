/** Everything that the show and the card say, in each locale. To reword them, edit only this file. */
import type { Locale } from "../../i18n/locales";
import { profileLink } from "../profile-links.ts";
import type { Tier } from "./tiers.ts";

/** Returns a URL without what a reader can leave out when typing it. */
function shortUrl(url: string): string {
  return url.replace(/^https:\/\/(www\.)?/, "");
}

/** What Mia says, in two lines. */
export type MiaLines = readonly [first: string, second: string];

/** Text of the show and of the card in one locale. */
export interface ShowStrings {
  /** The heading of the card, and the name in the other script after it. */
  name: string;
  otherName: string;
  /** The first part of the card: a label and what stands behind it. */
  profile: readonly (readonly [label: string, value: string])[];
  linksHeading: string;
  /** How Twitter (self-proclaimed X) is written behind its label, which differs in length. */
  twitter: string;
  /** Columns for the labels of the links. A longer label gets no line behind it. */
  linkLabelWidth: number;
  /**
   * What Mia says under the card at the end. A line has 39 columns together with its quotation
   * marks (the second one is indented by the first mark), and what does not fit is cut off. Both
   * lines together have to stay below 60 characters, or the show ends before she has said them.
   */
  mia: {
    name: string;
    quotes: readonly [open: string, close: string];
    lines: MiaLines;
    /** What she says instead at an outcome of the draw. */
    linesAt?: Partial<Record<Tier, MiaLines>>;
  };
  /** The last row of the show: what the command next to it does, and the chance of the outcome. */
  again: string;
  odds: string;
  /** The last row of the card: what the command next to it prints. */
  fullText: string;
}

const twitter = profileLink("twitter").url;

/** Text in each locale. The type requires every locale. */
export const SHOW_STRINGS: Record<Locale, ShowStrings> = {
  ja: {
    name: "創好リナ",
    otherName: "Tsukusu Lina",
    profile: [
      ["Role", "バーチャルイキリプログラマ"],
      ["Works", "フリーランスエンジニア"],
      ["Likes", "自動化 / 美しいコード / VR"],
      ["Langs", "TypeScript / Gleam / Emela"],
    ],
    linksHeading: "リンク",
    twitter: shortUrl(twitter),
    linkLabelWidth: 14,
    // Mia's words in Japanese: change them here
    mia: {
      name: "ミア",
      quotes: ["「", "」"],
      lines: ["curlで叩く人、", "ほんとにいたんですね。"],
      linesAt: {
        ssr: ["え、出たんですか。", "スクショ、撮ったほうがいいですよ。"],
      },
    },
    again: "もう1回",
    odds: "の確率",
    fullText: "全文",
  },
  en: {
    name: "Tsukusu Lina",
    otherName: "創好リナ",
    profile: [
      ["Role", 'Virtual "ikiri" programmer'],
      ["Works", "Freelance engineer"],
      ["Likes", "Automation / Clean code / VR"],
      ["Langs", "TypeScript / Gleam / Emela"],
    ],
    linksHeading: "Links",
    // The label is long, so the address does not fit behind it
    twitter: `@${twitter.slice(twitter.lastIndexOf("/") + 1)}`,
    linkLabelWidth: 8,
    // Mia's words in English: change them here
    mia: {
      name: "Mia",
      quotes: ['"', '"'],
      lines: ["Huh. So people really do", "curl this site."],
      linesAt: {
        ssr: ["Wait, you actually got one?", "You should screenshot this."],
      },
    },
    again: "Again",
    odds: "odds",
    fullText: "Full text",
  },
};

/** The links of the card that are the same in every locale. */
export const BLOG_ADDRESS = "ikili.pro/blog";
export const YOUTUBE_ADDRESS = shortUrl(profileLink("youtube").url);
export const GITHUB_ADDRESS = shortUrl(profileLink("github").url);
