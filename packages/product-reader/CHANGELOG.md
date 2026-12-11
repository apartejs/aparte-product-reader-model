# Changelog

All aparte-product-reader packages share the first two numbers of the version (`<model version>.<package fix>`).

## 1.0.1

Exports `createReader(bytes, language)` (a reader from model bytes you already have) and `fetchBytes(url)`. The
README points to `@aparte/product-reader-en` and `@aparte/product-reader-fr`, which bundle the model: this package
stays the runtime alone, which downloads it from Hugging Face. Same answers.

## 1.0.0

First release: the aparte-product-reader v1 models (English and French, 3.9 MB each) and `@aparte/product-reader`,
with `loadReader`, `ask` and `format`. Answers by quoting the product page; yes or no only when the model is sure;
silent when the page does not say.
