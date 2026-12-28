/**
 * The email address and the links to the profiles on other services, shared by the sections of the
 * top page (`src/components/home/`), `/llms.txt` (`src/lib/llms.ts`), the text version of the site
 * (`src/lib/text-site.ts`) and the site footer (`src/components/site/footer-links.ts`).
 */
import type { Locale } from "../i18n/locales";

/** The address that messages to Lina go to. This is the only place it is written. */
export const CONTACT_EMAIL = "contact@ikili.pro";

/**
 * The page on Marshmallow, which takes anonymous messages. It is a way to contact Lina and not a
 * profile, so it is left out of `PROFILE_LINKS` and is not in the footer.
 */
export const MARSHMALLOW: Pick<ProfileLink, "label" | "url" | "note"> = {
  label: { ja: "マシュマロ", en: "Marshmallow" },
  url: "https://marshmallow-qa.com/tsukusulina",
  note: { ja: "任意の文字列を送信可能", en: "Accepts any string" },
};

/** A profile on another service. */
export interface ProfileLink {
  /** Service of the profile, by which `profileLink` finds it. */
  id: "youtube" | "twitter" | "github" | "nostr" | "zenn";
  /** Name of the service in each locale. */
  label: Record<Locale, string>;
  /** URL of the profile. */
  url: string;
  /** What the profile is for, in each locale. */
  note: Record<Locale, string>;
  /**
   * Shorter form of the profile that the text version prints instead of `url`, for a URL
   * that does not fit in its 80 columns.
   */
  shortForm?: string;
}

/** The channel page on YouTube, which two sections of the top page link to. */
export const YOUTUBE_URL = "https://www.youtube.com/@LinaTsukusu";

/**
 * The public key of the official Nostr account in bech32, which the Nostr profile below and the
 * links to the posts on Nostr (`nostrArticleUrl` in `src/lib/blog/nostr-address.ts`) are built
 * from.
 */
export const NOSTR_NPUB =
  "npub1ljnatxkrh9mqzkj5h5pu6s97yk582xzdqp55afcch98rsaadec9sz4g9vt";

/**
 * Profiles on other services, in the order they are listed. X is written "Twitter(自称X)" in
 * Japanese and "Twitter (self-proclaimed X)" in English everywhere.
 */
export const PROFILE_LINKS: readonly ProfileLink[] = [
  {
    id: "youtube",
    label: { ja: "YouTube", en: "YouTube" },
    url: YOUTUBE_URL,
    note: { ja: "動画と配信", en: "Videos and streams" },
  },
  {
    id: "twitter",
    label: { ja: "Twitter(自称X)", en: "Twitter (self-proclaimed X)" },
    url: "https://x.com/TsukusuLina",
    note: { ja: "近況", en: "Updates" },
  },
  {
    id: "github",
    label: { ja: "GitHub", en: "GitHub" },
    url: "https://github.com/neverclear86",
    note: { ja: "ソースコード", en: "Source code" },
  },
  {
    id: "nostr",
    label: { ja: "Nostr", en: "Nostr" },
    url: `https://nostter.app/${NOSTR_NPUB}`,
    note: { ja: "近況", en: "Updates" },
    shortForm: `nostr:${NOSTR_NPUB}`,
  },
  {
    id: "zenn",
    label: { ja: "Zenn", en: "Zenn" },
    url: "https://zenn.dev/linatsukusu",
    note: { ja: "技術記事", en: "Tech articles" },
  },
];

/**
 * Returns the profile of `PROFILE_LINKS` whose `id` is `id`. It throws when there is none, which
 * the type of `id` and the unit test of every `id` rule out.
 */
export function profileLink(id: ProfileLink["id"]): ProfileLink {
  const link = PROFILE_LINKS.find((profile) => profile.id === id);
  if (link === undefined) {
    throw new Error(`PROFILE_LINKS has no profile with the id "${id}"`);
  }
  return link;
}
