# aparte-product-reader-model

Runtimes of [aparte-product-reader](https://huggingface.co/apartejs/aparte-product-reader): a 3.9 MB model that answers
a shopper's question from the product page, on the device, by quoting the page.

| package | | |
|---|---|---|
| [`@aparte/product-reader-en`](packages/product-reader-en) | the English model bundled, 3.9 MB, no download | `npm install @aparte/product-reader-en` |
| [`@aparte/product-reader-fr`](packages/product-reader-fr) | the French model bundled, 3.9 MB, no download | `npm install @aparte/product-reader-fr` |
| [`@aparte/product-reader`](packages/product-reader) | the runtime alone, downloads the model from Hugging Face | `npm install @aparte/product-reader` |

JavaScript (browser, Node ≥ 20), WebAssembly. The three packages share one runtime: the model packages carry a copy of
it, so they depend on nothing.

```js
import { loadReader } from "@aparte/product-reader-en";   // or -fr

const reader = await loadReader();   // the bundled model
const answer = reader.ask(pageText, "Is it machine washable?");
console.log(answer.answered ? reader.format(answer) : "The page does not say.");
```

The WebAssembly kernels are built from [`packages/product-reader/wasm/kernels.c`](packages/product-reader/wasm/kernels.c)
(`wasm/build.sh` rebuilds `src/kernels.js`). `packages/product-reader/src` holds the only editable copy of the
runtime: `npm run sync-runtime` copies it into the model packages, and a test fails if a copy is out of date.

The models are on Hugging Face with the parity references, and in the model packages. CI runs the unit tests, checks
that the bundled models are Hugging Face's files, and that the runtime gives the reference model's answers on 200
questions (invented product pages, English and French).

## License

MIT.
