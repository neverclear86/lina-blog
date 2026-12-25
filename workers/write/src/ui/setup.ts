import { field } from "./article-settings";
import type { Desk } from "./desk";
import { Dialog, reasonList } from "./dialog";
import { el, fill } from "./dom";

/** The page of GitHub that makes a key, with everything but the repository filled in. */
export function keyPageUrl(repository: string): string {
  const [owner] = repository.split("/");
  const url = new URL("https://github.com/settings/personal-access-tokens/new");
  url.search = new URLSearchParams({
    name: `write.ikili.pro ${new Date().toISOString().slice(0, 10)}`,
    description: "書く画面の、この端末の鍵",
    target_name: owner,
    expires_in: "none",
    contents: "write",
    statuses: "read",
  }).toString();
  return url.href;
}

/** Asks for the key of this device. The page works without it, but keeps everything to itself. */
export function openSetup(desk: Desk): void {
  const dialog = new Dialog({ title: "GitHub につなぐ", stays: true });
  const name = el("strong", {});
  const repository = el("input", {
    value: desk.repository(),
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: false,
    oninput: () => showRepository(),
  });
  const key = el("input", {
    type: "password",
    autocomplete: "off",
    placeholder: "github_pat_",
  });
  const link = el(
    "a",
    { target: "_blank", rel: "noopener", className: "secondary" },
    "GitHub で鍵を作る",
  );
  const showRepository = () => {
    const value = repository.value.trim();
    link.href = keyPageUrl(value);
    name.textContent = value.split("/").at(-1) ?? "";
  };
  showRepository();

  const result = el("div", { role: "alert" });
  const say = (message: HTMLElement) => {
    fill(result, message);
    // The keyboard may leave room for little more than the field.
    result.scrollIntoView({ block: "nearest" });
  };
  const connect = async () => {
    const value = key.value.trim();
    if (value === "") {
      key.focus();
      return;
    }
    button.disabled = true;
    say(el("p", { className: "wait" }, "確かめています"));
    const answer = await desk.connect(repository.value.trim(), value);
    button.disabled = false;
    if (answer.ok) dialog.close();
    else say(reasonList(answer.reasons));
  };
  const button = el(
    "button",
    { type: "submit", className: "primary" },
    "つなぐ",
  );
  const form = el(
    "form",
    {
      id: "setup",
      onsubmit: (event: SubmitEvent) => {
        event.preventDefault();
        if (!button.disabled) void connect();
      },
    },
    el(
      "ol",
      { className: "steps" },
      el(
        "li",
        {},
        el(
          "p",
          {},
          "鍵を作ります。Repository access で Only select repositories を選び、",
          name,
          " だけにします。ほかは入っています。",
        ),
        link,
      ),
      el(
        "li",
        {},
        el("p", {}, "できた鍵を貼ります。この端末の中だけに置きます。"),
        field("鍵", key),
        result,
      ),
    ),
    el(
      "details",
      {},
      el("summary", {}, "別のリポジトリにつなぐ"),
      field("リポジトリ", repository),
    ),
  );
  button.setAttribute("form", form.id);
  dialog.body.append(form);
  dialog.foot.append(
    el(
      "button",
      { type: "button", className: "quiet", onclick: () => dialog.close() },
      "あとで",
    ),
    button,
  );
}
