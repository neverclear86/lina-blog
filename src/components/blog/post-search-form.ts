/**
 * Script of `PostSearch`: shows the rows of the list (`li[data-search]`) that the text in the input
 * finds, and `[data-search-none]` in the place of the list when there are none. Without text the list
 * is as the build wrote it, with the older parts of each series folded (`data-folded`).
 */
import { fillIn } from "../../i18n/fill-in";
import { matchesSearch } from "../../lib/blog/post-search";

function start(form: HTMLFormElement): void {
  const input = form.querySelector("input");
  const status = form.querySelector<HTMLElement>("[role=status]");
  const none = document.querySelector<HTMLElement>("[data-search-none]");
  const rows = document.querySelectorAll<HTMLElement>("li[data-search]");
  if (input === null || status === null) return;

  const search = () => {
    const query = input.value.trim();
    let found = 0;
    for (const row of rows) {
      const { search: text = "", folded } = row.dataset;
      row.hidden =
        query === "" ? folded !== undefined : !matchesSearch(text, query);
      if (!row.hidden) found++;
    }
    if (none) none.hidden = found > 0;
    const { found: count = "", none: nothing = "" } = status.dataset;
    if (query === "") status.textContent = "";
    else status.textContent = found > 0 ? fillIn(count, found) : nothing;
  };
  /** Keeps the text in the address. Not at every key, because browsers limit how often it changes. */
  const keep = () => {
    const query = input.value.trim();
    const { pathname } = location;
    history.replaceState(
      history.state,
      "",
      query === "" ? pathname : `?${new URLSearchParams({ q: query })}`,
    );
  };

  input.addEventListener("input", search);
  input.addEventListener("change", keep);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    keep();
  });
  input.value = new URLSearchParams(location.search).get("q") ?? "";
  if (input.value !== "") search();
}

const form = document.querySelector<HTMLFormElement>("[data-post-search]");
if (form) start(form);
