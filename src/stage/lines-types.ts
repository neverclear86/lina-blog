/**
 * Types of the lines that Mia and Lina say on the stage. The lines themselves are in `lines-ja.ts`
 * and `lines-en.ts`, one `Script` for each language, and `lines.ts` picks the one for the language
 * of the page.
 *
 * In a text, `\n` breaks the line; a break before the punchline reads best.
 */
import type { Locale } from "../i18n/locales";
import type { ShotId } from "./shots";

/**
 * Faces of Mia: base (blank), smug, cat (cat mouth), flat (flat stare), side (side eye), doubt,
 * notice, blank (stunned), curious, droop, pout and away (looks away). She is mostly `base`;
 * another face marks a line where her feelings move.
 */
export type Face =
  | "base"
  | "smug"
  | "cat"
  | "flat"
  | "side"
  | "doubt"
  | "notice"
  | "blank"
  | "curious"
  | "droop"
  | "pout"
  | "away";

/**
 * Faces of Lina, matched to the official pictures: joy, wow (surprised), mukure (sulky), akire (fed
 * up, with a drop of sweat), hate (puzzled), wakaran (no idea), cry (teary) and shiro (blank white
 * eyes).
 */
export type LinaFace =
  | "joy"
  | "wow"
  | "mukure"
  | "akire"
  | "hate"
  | "wakaran"
  | "cry"
  | "shiro";

/** One line of Mia, with what follows it. */
export interface Line {
  face: Face;
  text: string;
  /** Narrower version for a small screen and for the bubble of the contact section. Defaults to `text`. */
  short?: string;
  /** What Lina answers when the line is over. */
  re?: string;
  /** Lina's face while she answers. */
  reFace?: LinaFace;
  /** What Mia says back to Lina's answer. */
  back?: Line;
  /** Sections in which the line is not said. */
  not?: ShotId[];
  /** Sections the reader must have come from for the line to be said. */
  from?: ShotId[];
  /** Whether the line is only for screens with a keyboard. */
  pc?: boolean;
}

/** A question that the reader can ask Mia. */
export interface Ask {
  /** Text of the button. */
  q: string;
  /** Answers, said one after another each time the question is asked. */
  a: Line[];
  /** Section that opens while Mia answers. */
  go?: ShotId;
  /** Whether the large screen of the videos turns to the one that she names, `FIRST_VIDEO`. */
  advise?: boolean;
}

/** Commands of the prompt that have a line of their own (`COMMANDS` in `lines.ts`). */
export type ReplyKey =
  | "man"
  | "home"
  | "ls"
  | "pwd"
  | "sudo"
  | "rm"
  | "cat"
  | "emacs"
  | "editor"
  | "uname"
  | "git"
  | "colon"
  | "lisp"
  | "curl"
  | "top"
  | "history"
  | "echo"
  | "date";

/** Everything that is said on the stage in one language. */
export interface Script {
  names: { lina: string; mia: string };
  /** Joins a name and what that person said, for screen readers. */
  quote: (name: string, text: string) => string;
  /** What joins two lines of a text when it is read out as one: nothing in Japanese, a space in English. */
  wordSpace: string;
  /** Texts of the button that opens the questions, and of the same button while they are open. */
  buttons: { ask: string; close: string };
  /** Name of the button over the face of the person on the stage. */
  poke: (name: string) => string;
  /** Added to `poke` where the person can be turned with the arrow keys. */
  pokeTurn: string;
  /** Milliseconds that a character takes when a text is typed out. */
  pace: number;
  /** What Lina says first: on the first visit, and on the visits after it. */
  hello: readonly [string, string];
  /** Lines for arriving at each section, said once each from the top. */
  guide: Record<ShotId, Line[]>;
  /** When the questions are opened. */
  open: Line;
  asks: Ask[];
  /** The request to stop the movement and the one to start it again. */
  freeze: readonly { q: string; a: Line }[];
  /** Note left in Mia's window while she is on the stage. */
  note: string;
  /** When her empty window is pressed. */
  away: Line;
  /** When nothing happens for a while. */
  idle: Line[];
  /** Said first to a visitor between 1 and 5 in the morning. */
  late: Line;
  /**
   * When someone is touched: Lina's lines (without a face she keeps her usual one), what Mia says
   * about it, Mia's own lines, and after turning someone around.
   */
  touch: {
    lina: { face?: LinaFace; text: string }[];
    mia: Line[];
    self: Line[];
    spun: Line[];
  };
  /** Remarks on the element with the same `data-note`. */
  notes: Record<string, Line>;
  replies: Record<ReplyKey, Line>;
  /** For the command of the section that is already open. */
  here: Line;
  /** For an unknown command: the first, second and third time. */
  unknown: readonly Line[];
}

/** The `Script` of each language. */
export type Scripts = Record<Locale, Script>;
