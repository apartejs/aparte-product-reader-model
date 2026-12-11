# @aparte/product-reader-fr

[aparte-product-reader](https://apartejs.dev/models/product-reader/) with its **French** model bundled: answers a shopper's question from the product
page they are reading, **on the device**. 3.9 MB installed, no configuration, no download, no API call: nothing leaves
the browser.

It finds the sentence of the page that answers, says **yes** or **no** when it is sure, and quotes the page word for
word. When the page does not say, it says nothing rather than guess.

```
Page : Plaid Nordique en laine. 130 x 170 cm, 100 % laine mérinos. Lavage à la main uniquement, à l'eau froide,
       ne pas sécher en machine. […] Fabriqué au Portugal. Ne convient pas aux enfants de moins de 3 ans.

Q : Est-ce que je peux le laver en machine ?
R : D'après la fiche, non : « Lavage à la main uniquement, à l'eau froide, ne pas sécher en machine. »
Q : Où est-il fabriqué ?   R : La fiche indique : « Fabriqué au Portugal. »
Q : De quelle couleur ?    R : (rien : la fiche ne le dit pas)
```

For English pages, install [`@aparte/product-reader-en`](https://www.npmjs.com/package/@aparte/product-reader-en).
[`@aparte/product-reader`](https://www.npmjs.com/package/@aparte/product-reader) is the same runtime without a model, which downloads the models from
Hugging Face. WebAssembly engine, on one CPU core: about 0.3 s for a short page (250 tokens), 1.2 s for a page read in
full (930 tokens).

## Install

```sh
npm install @aparte/product-reader-fr
```

## Use

```js
import { loadReader } from "@aparte/product-reader-fr";

const reader = await loadReader();   // the bundled model, its SHA-256 checked
const answer = reader.ask(pageText, "Est-ce qu'il est imperméable ?");

if (answer.answered) {
  console.log(reader.format(answer));   // D'après la fiche, non : « Ne convient pas aux enfants de moins de 3 ans. »
  highlight(answer.passage.start, answer.passage.end);    // the passage the model found, inside the quote
} else {
  console.log("The page does not say.");                  // answer.reason: "not_sure" or "nothing_found"
}
```

### In a bundled app

With no argument, `loadReader()` uses the model that ships inside the package: read from disk in Node, fetched from
`modelUrl` in a browser that loads the package as plain ES modules.

A bundler rewrites neither `import.meta.url` nor the model's path, so once your app is built that URL points next to
your bundle rather than inside the package. Serve the `.bin` and hand it over:

```js
// Vite: let the bundler emit the file and give you its URL
import modelUrl from "@aparte/product-reader-fr/model?url";

const reader = await loadReader({ url: modelUrl });
```

```js
// anywhere else: copy node_modules/@aparte/product-reader-fr/model/product-reader-v1-fr.bin
// into the directory you serve, then
const reader = await loadReader({ url: "/models/product-reader-v1-fr.bin" });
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
(`D'après la fiche, oui :`, `Oui, la fiche indique :`, …).

### In a Web Worker

`ask` is synchronous: on one CPU core it takes about 0.3 s for a short page and 1.2 s for a page read in full, during
which a page's main thread would freeze. In a browser, run the reader in a worker:

```js
// reader-worker.js
import { loadReader } from "@aparte/product-reader-fr";
import modelUrl from "@aparte/product-reader-fr/model?url";   // with Vite; see "In a bundled app"

const ready = loadReader({ url: modelUrl });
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
worker.postMessage({ id: 1, page: pageText, question: "Est-ce qu'il est imperméable ?" });
```

The answer is a plain object: it crosses `postMessage` as it is. Bundlers such as Vite and webpack 5 handle the
`new URL(…, import.meta.url)` form.

### Options

- `loadReader({ url })` or `loadReader({ model })`: the model from where you serve it, or its `.bin` bytes. The hash is
  checked unless `verify: false` (for a model of your own).
- `reader.ask(page, question, { threshold, verdictThreshold })`: answer more often (lower `threshold`, more invented
  answers) or less often; say yes or no more or less readily.
- `loadReader({ wasm: false })`: plain JavaScript engine, much slower (for environments without WebAssembly).

## How good

On a test set of real product pages from many shops (not published: the pages belong to their owners), with the
answers judged by an LLM, at the threshold where the model answers at most 5 % of the questions the page does not
answer:

| | correct (of the questions the page answers) | wrongly silent | invented (of the others) |
|---|---|---|---|
| French (the English set translated, 1,702 questions, 1,033 answered by the page) | **71.8 %** | 23.0 % | 4.9 % |

Questions include direct ones, yes/no, rephrased, traps (the page says something close but different) and questions
about another product.

Known weaknesses: "no" verdicts are less reliable than "yes" (they are said only when the model is sure), and the
French model stays silent more often than the English one. The French figure moves by about ±3.7 points from one
sample of questions to another. The test pages are product blocks of at most 3,700 characters. With a long text that holds other
products, the model can quote a neighbour: pass the product block (see [What to pass](#what-to-pass)). On such texts
of 4,500 to 10,000 characters: 34 % correct (success by text length:
[model card](https://huggingface.co/apartejs/aparte-product-reader#text-length)).

## Files and models

`model/product-reader-v1-fr.bin` (export `@aparte/product-reader-fr/model`): the same file as on Hugging Face,
[apartejs/aparte-product-reader](https://huggingface.co/apartejs/aparte-product-reader), with the parity references.
11.7 M parameters, body in 2 bits, word table in 4 bits.

## License

MIT.
