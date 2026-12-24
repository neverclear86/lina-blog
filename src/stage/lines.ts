/**
 * The lines of the stage in the language of the page (`<html lang>`), and the commands that the
 * prompt beside the logo accepts. The lines are written in `lines-ja.ts` and `lines-en.ts`.
 */
import type { Locale } from "../i18n/locales";
import { en } from "./lines-en";
import { ja } from "./lines-ja";
import type { Line, ReplyKey, Scripts } from "./lines-types";
import type { ShotId } from "./shots";

export type { Face, LinaFace, Line } from "./lines-types";

const scripts: Scripts = { ja, en };

/**
 * The lines in the language of the page. Only the type of the locales is imported: their values
 * would come in a file of their own, which the contact form uses too, and hold up the start.
 */
export const SCRIPT = scripts[document.documentElement.lang as Locale] ?? ja;

/** A command of the prompt. Every command shown in a heading is here and works. */
export interface Command {
  match: RegExp;
  /** Section to open. */
  go?: ShotId;
  /** URL to open in a new tab. */
  open?: string;
  /** What Mia says to it. */
  say?: Line;
}

const command = (
  match: RegExp,
  reply?: ReplyKey,
  rest: Omit<Command, "match" | "say"> = {},
): Command => ({
  match,
  say: reply && SCRIPT.replies[reply],
  ...rest,
});

/** The commands in the order they are tried. */
export const COMMANDS: readonly Command[] = [
  command(
    /^(whoami|id|(cd )?(~\/)?about|(su|finger|ssh) (- )?lina)$/i,
    undefined,
    { go: "about" },
  ),
  command(/^man lina$/i, "man", { go: "about" }),
  command(/^((ls( -\w+)?|cd) )?(~?\/)?blog$/i, undefined, { go: "blog" }),
  command(/^(watch( lina)?|cd (~\/)?watch|(open )?youtube)$/i, undefined, {
    go: "watch",
  }),
  command(
    /^((su|cd|man|ssh|finger|ping|watch|mail) (- |~\/)?)?mia$/i,
    undefined,
    { go: "mia" },
  ),
  command(/^((ping|mail)( lina)?|(cd )?(~\/)?contact)$/i, undefined, {
    go: "contact",
  }),
  command(/^(cd( ~| \/| \.\.)?|clear|exit|logout)$/i, "home", { go: "hero" }),
  command(/^(ls|ll|help|man|\?|dir)( .*)?$/i, "ls"),
  command(/^pwd$/i, "pwd"),
  command(/^sudo\b/i, "sudo"),
  command(/^rm\b/i, "rm"),
  command(/^cat\b/i, "cat"),
  command(/^emacs\b/i, "emacs"),
  command(/^(vi|vim|nvim|nano)\b/i, "editor"),
  command(/^(uname|neofetch|fastfetch)\b/i, "uname"),
  command(/^(open )?github$/i, undefined, {
    open: "https://github.com/neverclear86",
  }),
  command(/^(open )?zenn$/i, undefined, {
    open: "https://zenn.dev/linatsukusu",
  }),
  command(/^git\b/i, "git"),
  command(/^:/, "colon"),
  command(/^[('`]/, "lisp"),
  command(/^(curl|wget)\b/i, "curl"),
  command(/^(top|htop|btop|ps)\b/i, "top"),
  command(/^history$/i, "history"),
  command(/^(hello|hi|hey|echo)\b/i, "echo"),
  command(/^(date|cal|uptime)$/i, "date"),
];

/** Commands that Tab completes. */
export const WORDS = [
  ...[
    "whoami",
    "about",
    "blog",
    "watch lina",
    "mia",
    "man lina",
    "ping lina",
    "contact",
    "youtube",
    "github",
    "zenn",
  ],
  ...[
    "ls",
    "pwd",
    "sudo",
    "rm",
    "cat",
    "emacs",
    "vim",
    "uname",
    "neofetch",
    "git",
    "curl",
    "top",
    "history",
    "clear",
    "exit",
  ],
];
