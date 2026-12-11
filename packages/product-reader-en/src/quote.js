// GENERATED FILE — a verbatim copy of packages/product-reader/src/quote.js, bundled here
// so that this package has no dependency. Edit the original, then run
// `npm run sync-runtime` from the repository root.

// The quote shown to the shopper: the sentence of the page that holds the passage the model found, kept short.
// Same rule as prep_citation.citation_courte in the training repository (checked identical on 3,479 answers).
//
//  - the whole sentence (or line) if it is at most 140 characters;
//  - otherwise the clause that holds the passage (between commas, semicolons, colons, dashes), widened to the
//    following clauses, then the previous ones, until it is at least 50 characters; parentheses kept whole;
//  - if that is still over 140 characters, the passage and 8 words on each side (only if it saves 30 characters);
//  - whole words only, and "…" where the sentence is cut.

const MAX_CHARS = 140, MIN_CHARS = 50, WORDS = 8;

export function shortQuote(page, start, end) {
  const bounds = [];
  for (const m of page.matchAll(/[.!?](\s+|$)|\n+/g)) bounds.push(m.index + m[0].length);
  let from = Math.max(0, ...bounds.filter((b) => b <= start));
  let to = Math.min(page.length, ...bounds.filter((b) => b >= end));
  while (from < start && /\s/.test(page[from])) from++;
  while (to > end && /\s/.test(page[to - 1])) to--;
  let a = from, b = to;
  const count = (s, c) => s.split(c).length - 1;
  if (to - from > MAX_CHARS) {
    const seps = [];
    const re = /\s*[;,:|•·–—]\s+|\s+-\s+/g;
    re.lastIndex = from;
    let m;
    while ((m = re.exec(page)) && m.index < to) {
      const s = [m.index, m.index + m[0].length];
      if (s[1] <= to && (s[1] <= start || s[0] >= end)) seps.push(s);
    }
    const left = seps.filter((s) => s[1] <= start).sort((x, y) => y[0] - x[0]);
    const right = seps.filter((s) => s[0] >= end).sort((x, y) => x[0] - y[0]);
    a = left.length ? left[0][1] : from;
    b = right.length ? right[0][0] : to;
    const nextRight = right.slice(1).map((s) => s[0]).concat(right.length ? [to] : []);
    const nextLeft = left.slice(1).map((s) => s[1]).concat(left.length ? [from] : []);
    while (b - a < MIN_CHARS && (nextRight.length || nextLeft.length)) {
      if (nextRight.length) b = nextRight.shift(); else a = nextLeft.shift();
    }
    let t = page.slice(a, b);
    const close = page.indexOf(")", b);
    if (count(t, "(") > count(t, ")") && close >= 0 && close < to) b = close + 1;
    t = page.slice(a, b);
    if (count(t, ")") > count(t, "(")) { const k = page.lastIndexOf("(", a - 1); if (k >= from && k < a) a = k; }
    if (b - a > MAX_CHARS) {
      const wl = [...page.slice(a, start).matchAll(/\S+/g)].map((x) => x.index + a);
      const wr = [...page.slice(end, b).matchAll(/\S+/g)].map((x) => x.index + x[0].length + end);
      const a2 = wl.length >= WORDS ? wl[wl.length - WORDS] : a, b2 = wr.length >= WORDS ? wr[WORDS - 1] : b;
      if ((b - a) - (b2 - a2) >= 30) { a = a2; b = b2; }
    }
  }
  const text = page.slice(a, b).split(/\s+/).filter(Boolean).join(" ");
  return (a > from ? "… " : "") + text + (b < to ? " …" : "");
}

// Openings, chosen by the display, not by the model: they rotate so that two answers in a row do not start the same
// way. The verdict is only said when the model is sure (see ProductReader.ask).
export const OPENINGS = {
  en: {
    yes: ["According to the page, yes:", "Yes, the page says:", "Yes. From the page:", "Yes, according to the page:"],
    no: ["According to the page, no:", "No, the page says:", "No. From the page:", "No, according to the page:"],
    none: ["According to the page:", "The page says:", "Here is what the page says:", "From the page:"],
  },
  fr: {
    yes: ["D'après la fiche, oui :", "Oui, la fiche indique :", "Oui. La fiche précise :", "Oui, d'après la fiche :"],
    no: ["D'après la fiche, non :", "Non, la fiche indique :", "Non. La fiche précise :", "Non, d'après la fiche :"],
    none: ["D'après la fiche :", "La fiche indique :", "Voici ce que dit la fiche :", "La fiche précise :"],
  },
};

export function quoteMarks(language, text) {
  return language === "fr" ? `« ${text} »` : `"${text}"`;
}
