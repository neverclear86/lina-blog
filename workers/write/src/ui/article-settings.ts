import { articleUrl } from "../../../../src/lib/article/article-url";
import { isZennTarget } from "../../../../src/lib/article/zenn-article";
import { slugOnDay } from "../sync/slug";
import type { ArticleView } from "./article";
import {
  defaultsOf,
  parseTopics,
  readFields,
  writeSponsor,
} from "./article-fields";
import type { ArticleRow } from "./desk";
import { ask, Dialog } from "./dialog";
import { el, fill } from "./dom";
import { UNTITLED } from "./list";

export type ArticleSettingsOptions = {
  view: ArticleView;
  row: ArticleRow;
  /** The series of all the articles, to choose from. Empty and repeated ones do not matter. */
  seriesNames: readonly string[];
  onWithdraw: () => void;
  /** Called with the text that the author saw when they were asked. */
  onRevert: (seen: string) => Promise<void>;
  /** Called with the text that the author saw when they were asked. */
  onRemove: (seen: string) => Promise<void>;
};

let ids = 0;

/** An input with its label above and a hint below. */
export function field(
  label: string,
  input: HTMLElement,
  hint?: string,
): HTMLElement {
  ids++;
  input.id = `field-${ids}`;
  if (hint !== undefined) {
    input.setAttribute("aria-describedby", `hint-${ids}`);
  }
  return el(
    "div",
    { className: "field" },
    el("label", { htmlFor: input.id }, label),
    input,
    hint !== undefined &&
      el("p", { id: `hint-${ids}`, className: "hint" }, hint),
  );
}

/** A switch with its label on the left. */
export function toggle(
  label: string,
  checked: boolean,
  onChange: (checked: boolean) => void,
  hint?: string,
): HTMLElement {
  const input = el("input", {
    type: "checkbox",
    className: "switch",
    role: "switch",
    checked,
    onchange: () => onChange(input.checked),
  });
  return el(
    "label",
    { className: "toggle" },
    el(
      "span",
      {},
      label,
      hint !== undefined && el("span", { className: "hint" }, hint),
    ),
    input,
  );
}

/** The fields of an article that are not on its page, and what can be done with the whole article. */
export function openArticleSettings(options: ArticleSettingsOptions): Dialog {
  const { view, row } = options;
  const dialog = new Dialog({ title: "記事の設定" });

  if (view.broken) {
    dialog.body.append(
      el(
        "p",
        {},
        "先頭の設定（--- の間）を読めないので、ここでは直せません。本文の欄で直してください。",
      ),
    );
  } else {
    const fields = readFields(view.head);
    const defaults = defaultsOf(view.head, view.body);
    const emoji = el("input", {
      className: "emoji",
      value: fields.emoji,
      placeholder: defaults.emoji,
      autocomplete: "off",
      oninput: () => view.setField("emoji", emoji.value.trim()),
    });
    const description = el("textarea", {
      rows: 3,
      value: fields.description,
      placeholder: defaults.description,
      oninput: () =>
        view.setField(
          "description",
          description.value.replace(/\s*\n\s*/g, " "),
        ),
    });
    const names = el(
      "datalist",
      { id: "series-names" },
      ...[...new Set(options.seriesNames)]
        .filter(Boolean)
        .map((value) => el("option", { value })),
    );
    const series = el("input", {
      value: fields.series,
      autocomplete: "off",
      oninput: () => view.setField("series", series.value.trim()),
    });
    series.setAttribute("list", names.id);
    const topics = el("input", {
      value: fields.topics.join(" "),
      autocomplete: "off",
      autocapitalize: "off",
      oninput: () => view.setField("topics", parseTopics(topics.value)),
    });
    const name = el("input", {
      value: fields.sponsorName,
      autocomplete: "off",
    });
    const url = el("input", {
      type: "url",
      value: fields.sponsorUrl,
      autocomplete: "off",
      placeholder: "https://",
    });
    for (const input of [name, url]) {
      input.addEventListener("input", () =>
        view.setHead(writeSponsor(view.head, name.value, url.value)),
      );
    }
    dialog.body.append(
      field("絵文字", emoji),
      field("説明", description, "空なら、最初の段落から作ります"),
      field("シリーズ", series, "同じ名前の記事が、日付の順につながります"),
      names,
      field("タグ", topics, "空白で区切って 5 つまで"),
    );
    if (isZennTarget(fields.tags) || fields.zenn) {
      dialog.body.append(
        toggle("Zenn にも出す", fields.zenn, (on) => view.setField("zenn", on)),
      );
    }
    dialog.body.append(
      el(
        "details",
        { open: fields.sponsorName !== "" || fields.sponsorUrl !== "" },
        el("summary", {}, "提供"),
        field("名前", name),
        field("URL", url),
      ),
    );
  }

  const address = el(
    "p",
    { className: "address" },
    row.published
      ? el(
          "a",
          { href: articleUrl(view.slug), target: "_blank", rel: "noopener" },
          articleUrl(view.slug),
        )
      : // The day in the slug becomes the one on which it goes out.
        articleUrl(slugOnDay(view.slug, view.text, "公開した日")),
  );
  const actions = el("div", { className: "actions" });
  const act = (
    label: string,
    title: string,
    message: string,
    run: (seen: string) => Promise<void>,
  ) =>
    el(
      "button",
      {
        type: "button",
        className: "danger",
        disabled: row.checking,
        onclick: async () => {
          const seen = view.text;
          if (!(await ask(dialog, title, message, label))) return;
          dialog.close();
          await run(seen);
        },
      },
      label,
    );
  const title = view.broken
    ? UNTITLED
    : readFields(view.head).title || UNTITLED;
  fill(
    actions,
    row.published && row.changed
      ? act(
          "出ている版に戻す",
          "出ている版に戻しますか",
          "まだ出していない直しは消えます。",
          options.onRevert,
        )
      : null,
    row.published
      ? el(
          "button",
          {
            type: "button",
            className: "danger",
            disabled: row.checking,
            onclick: () => {
              dialog.close();
              options.onWithdraw();
            },
          },
          "取り下げる",
        )
      : act(
          "消す",
          "記事を消しますか",
          `「${title}」を消します。ほかの端末からも消えます。`,
          options.onRemove,
        ),
  );
  dialog.body.append(address, actions);
  return dialog;
}
