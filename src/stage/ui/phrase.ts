// For browsers without support for the setting that does not break lines inside a phrase
// (word-break: auto-phrase), insert <wbr> where breaking is allowed.

const kana = /^[ぁ-んー]+$/,
  /** Characters that cannot start a line */ tail =
    /^[、。，．・！？」』）】〉》…‥：；％]/,
  /** Characters that cannot end a line */ open = /[「『（【〈《]$/;

/** Split the text where it may break */
function split(text: string, words: Intl.Segmenter) {
  const out: string[] = [];
  let last = "";
  for (const { segment: w } of words.segment(text)) {
    // Particles and word endings stick to the preceding word, and the prefixes "お" and "ご" to the
    // following one. A run of nouns stays as one unit
    const cut =
      last &&
      !tail.test(w) &&
      !kana.test(w) &&
      !open.test(last) &&
      !/^[おご]$/.test(last) &&
      /[ぁ-ん、。！？…」）]$/.test(last);
    if (cut || !out.length) out.push(w);
    else out[out.length - 1] += w;
    last = w;
  }
  return out;
}

export function phrases(list: Iterable<HTMLElement>) {
  if (
    document.documentElement.lang !== "ja" ||
    CSS.supports("word-break", "auto-phrase") ||
    typeof Intl.Segmenter === "undefined"
  )
    return;
  const words = new Intl.Segmenter("ja", { granularity: "word" });
  for (const el of list) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
      nodes: Text[] = [];
    while (walk.nextNode()) nodes.push(walk.currentNode as Text);
    for (const n of nodes) {
      const parts = split(n.data, words);
      if (parts.length > 1)
        n.replaceWith(
          ...parts.flatMap((p, i) =>
            i ? [document.createElement("wbr"), p] : [p],
          ),
        );
    }
    el.style.wordBreak = "keep-all";
    el.style.overflowWrap = "anywhere";
  }
}
