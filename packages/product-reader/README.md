# @aparte/product-reader

Answers a shopper's question from the product page they are reading, **on the device**: no API call, no server, nothing
leaves the browser.

It finds the sentence of the page that answers, says **yes** or **no** when it is sure, and quotes the page word for
word. When the page does not say, it says nothing rather than guess.

```
Page: Nordic Wool Throw. 130 x 170 cm, 100% merino wool. Hand wash only in cold water, do not tumble dry. […]
      Made in Portugal. Not suitable for children under 3 years.

Q: Is it suitable for a baby?   A: According to the page, no: "Not suitable for children under 3 years."
Q: Where is it made?            A: The page says: "Made in Portugal."
Q: What colour is it?           A: (nothing: the page does not say)

Page: Plaid Nordique en laine. […] Lavage à la main uniquement, à l'eau froide, ne pas sécher en machine. […]
Q: Est-ce que je peux le laver en machine ?
A: D'après la fiche, non : « Lavage à la main uniquement, à l'eau froide, ne pas sécher en machine. »
```

One model per language (English, French), **3.9 MB** each. **This package is the runtime alone**: it downloads the
model of the language you ask for from Hugging Face (a pinned commit) and checks its SHA-256. If you just want it to
work, install [`@aparte/product-reader-en`](https://www.npmjs.com/package/@aparte/product-reader-en) or
[`@aparte/product-reader-fr`](https://www.npmjs.com/package/@aparte/product-reader-fr) instead: same runtime, the model
bundled, no download. WebAssembly engine, on one CPU core: about 0.3 s for a short page (250 tokens), 1.2 s for a page
read in full (930 tokens).

## Install

```sh
npm install @aparte/product-reader
```

## Use

```js
import { loadReader } from "@aparte/product-reader";

const reader = await loadReader({ language: "en" });       // "en" or "fr"
const answer = reader.ask(pageText, "Is it waterproof?");

if (answer.answered) {
  console.log(reader.format(answer));   // According to the page, no: "Not suitable for children under 3 years."
  highlight(answer.passage.start, answer.passage.end);    // the passage the model found, inside the quote
} else {
  console.log("The page does not say.");                  // answer.reason: "not_sure" or "nothing_found"
}
```

### What to pass

**Pass the product block, not the whole page**: the title, the description and the specifications, as text. The model
reads about 3,500 characters (1,024 tokens with the question); the end of a longer text is not read, and
`answer.truncated` says so. A whole page also brings the menu, the reviews and "related products", whose prices and
sizes the model may quote instead of the product's own.

```js
const pageText = [".product-title", ".product-description", ".product-specs"]   // your shop's selectors
  .map((s) => document.querySelector(s)?.innerText ?? "")
  .join("\n");
```

### The answer

| field | |
|---|---|
| `answered` | `false` when the model is not confident enough that the page answers |
| `verdict` | `"yes"` or `"no"` when the question asks and the model is sure (probability ≥ 0.9), else `null` |
| `quote` | the sentence of the page that holds the passage, kept short (a clause when the sentence is long), `…` where cut |
| `passage` | `{ start, end, text }`: the exact passage found, as positions in `pageText` |
| `choice` | the model's raw choice and its probabilities (`yes`, `no`, `neutral`), even when no verdict is said |
| `confidence`, `threshold` | the model's confidence and the level needed to answer |

`reader.format(answer)` builds the sentence to show, with an opening that changes from one answer to the next
(`Yes, the page says:`, `According to the page, yes:`, …; in French `D'après la fiche, oui :`, `Oui, la fiche
indique :`, …).

### In a Web Worker

`ask` is synchronous: on one CPU core it takes about 0.3 s for a short page and 1.2 s for a page read in full, during
which a page's main thread would freeze. In a browser, run the reader in a worker:

```js
// reader-worker.js
import { loadReader } from "@aparte/product-reader";

const ready = loadReader({ language: "en" });
onmessage = async ({ data: { id, page, question } }) => {
  const reader = await ready;
  const answer = reader.ask(page, question);
  postMessage({ id, answer, text: answer.answered ? reader.format(answer) : null });
};
```

```js
// main thread
const worker = new Worker(new URL("./reader-worker.js", import.meta.url), { type: "module" });
worker.onmessage = ({ data }) => show(data.text ?? "The page does not say.", data.answer);
worker.postMessage({ id: 1, page: pageText, question: "Is it waterproof?" });
```

The answer is a plain object: it crosses `postMessage` as it is. Bundlers such as Vite and webpack 5 handle the
`new URL(…, import.meta.url)` form.

### Options

- `loadReader({ language, url })` or `loadReader({ language, model })`: the model from where you serve it, or its
  `.bin` bytes; `createReader(bytes, language)` does the same from bytes you already have. The hash is checked unless
  `verify: false` (for a model of your own). The model packages carry the files: `@aparte/product-reader-en/model`,
  `@aparte/product-reader-fr/model`.
- `reader.ask(page, question, { threshold, verdictThreshold })`: answer more often (lower `threshold`, more invented
  answers) or less often; say yes or no more or less readily.
- `loadReader({ wasm: false })`: plain JavaScript engine, much slower (for environments without WebAssembly).

## How good

On a test set of real product pages from many shops (not published: the pages belong to their owners), with the
answers judged by an LLM, at the threshold where the model answers at most 5 % of the questions the page does not
answer:

| | correct (of the questions the page answers) | wrongly silent | invented (of the others) |
|---|---|---|---|
| English (1,777 questions, 1,105 answered by the page) | **78.7 %** | 15.8 % | 4.9 % |
| French (the same set translated, 1,702 questions) | **71.8 %** | 23.0 % | 4.9 % |

Questions include direct ones, yes/no, rephrased, traps (the page says something close but different) and questions
about another product. The test set is small for the 5 % point: the French figure moves by about ±3.7 points from one
sample of questions to another.

Known weaknesses: "no" verdicts are less reliable than "yes" (they are said only when the model is sure); the model
stays silent more often in French. The test pages are product blocks of at most 3,700 characters. With a long text
that holds other products, the model can quote a neighbour: pass the product block (see [What to pass](#what-to-pass)).
On such texts of 4,500 to 10,000 characters: 39 % correct in English, 34 % in French (success by text length:
[model card](https://huggingface.co/apartejs/aparte-product-reader#text-length)).

## Files and models

The models are on Hugging Face, [apartejs/aparte-product-reader](https://huggingface.co/apartejs/aparte-product-reader)
(`product-reader-v1-en.bin`, `product-reader-v1-fr.bin`, with the parity references), and bundled in
`@aparte/product-reader-en` and `@aparte/product-reader-fr`. 11.7 M parameters, body in 2
bits, word table in 4 bits.

## License

MIT.
