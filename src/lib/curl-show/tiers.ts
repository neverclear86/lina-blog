/**
 * The draw that decides which show curl gets, and the addresses of the files the build writes for
 * it. The Worker and the build both read this file, so it has no imports that need Node.
 */
import type { Locale } from "../../i18n/locales";

/** The outcomes of the draw, from the most common to the rarest. */
export const TIERS = ["r", "sr", "ssr"] as const;

/** An outcome of the draw. */
export type Tier = (typeof TIERS)[number];

/** How often each outcome is drawn, in percent. The end of the show prints the number. */
export const TIER_ODDS: Record<Tier, number> = { r: 80, sr: 19.5, ssr: 0.5 };

/** Returns the outcome for `roll`, a number from 0 up to but not including 1. */
export function drawTier(roll: number): Tier {
  const percent = roll * 100;
  if (percent < TIER_ODDS.ssr) return "ssr";
  if (percent < TIER_ODDS.ssr + TIER_ODDS.sr) return "sr";
  return "r";
}

/** Path of the packed show (`packShow`) for an outcome in a locale. */
export function showPath(locale: Locale, tier: Tier): string {
  return `/ansi/show/${locale}-${tier}.bin`;
}

/** Path of the card that does not move, in a locale. */
export function cardPath(locale: Locale): string {
  return `/ansi/card/${locale}.txt`;
}
