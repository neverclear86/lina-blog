/**
 * The Markdown of the editor: the syntax tree that `looks.ts` and `commands.ts` read, and the Enter
 * and Backspace that continue a list or a quote and leave it.
 *
 * It is not `markdown()` of `@codemirror/lang-markdown`, which also reads the HTML in an article, with
 * the CSS and the JavaScript in it. Nothing here shows what it finds, and its parsers were a fifth of
 * the page. It would also turn a pasted address into a link before `commands.pasteLink` is asked.
 */
import { markdownKeymap, markdownLanguage } from "@codemirror/lang-markdown";
import { LanguageSupport } from "@codemirror/language";
import { Prec } from "@codemirror/state";
import { keymap } from "@codemirror/view";

export const articleMarkdown = new LanguageSupport(markdownLanguage, [
  // Before the Enter and the Backspace of the default keys.
  Prec.high(keymap.of(markdownKeymap)),
]);
