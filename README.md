# aparte-product-reader-model

Runtimes of [aparte-product-reader](https://huggingface.co/apartejs/aparte-product-reader): a 3.9 MB model that answers
a shopper's question from the product page, on the device, by quoting the page.

| package | | |
|---|---|---|
| [`@aparte/product-reader`](packages/product-reader) | JavaScript (browser, Node ≥ 20), WebAssembly | `npm install @aparte/product-reader` |

```js
import { loadReader } from "@aparte/product-reader";

const reader = await loadReader({ language: "en" });   // or "fr"
const answer = reader.ask(pageText, "Is it machine washable?");
console.log(answer.answered ? reader.format(answer) : "The page does not say.");
```

The WebAssembly kernels are built from [`packages/product-reader/wasm/kernels.c`](packages/product-reader/wasm/kernels.c)
(`wasm/build.sh` rebuilds `src/kernels.js`). The models and the parity references live on Hugging Face. CI runs the unit tests and checks that the package gives the
reference model's answers on 200 questions (invented product pages, English and French).

## License

MIT.
