# Changelog

All aparte-product-reader packages share the first two numbers of the version (`<model version>.<package fix>`).

## 1.0.1

The models in npm: `@aparte/product-reader-en` and `@aparte/product-reader-fr` (1.0.0) bundle the runtime and one
model each (3.9 MB, export `/model`), so `loadReader()` needs no argument and no network. A bundled app passes the
served file as `url` (Vite: `import url from "@aparte/product-reader-en/model?url"`). `@aparte/product-reader` 1.0.1
stays the runtime alone, which downloads the model from Hugging Face, and now exports `createReader(bytes, language)`
and `fetchBytes(url)`. Same answers: CI checks that the bundled files are Hugging Face's, and parity on them.

## 1.0.0

First release: the aparte-product-reader v1 models (English and French, 3.9 MB each) and `@aparte/product-reader`,
with `loadReader`, `ask` and `format`. Answers by quoting the product page; yes or no only when the model is sure;
silent when the page does not say.
