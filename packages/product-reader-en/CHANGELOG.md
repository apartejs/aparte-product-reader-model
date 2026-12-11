# Changelog

All aparte-product-reader packages share the first two numbers of the version (`<model version>.<package fix>`).

## 1.0.0

First release: the runtime of `@aparte/product-reader` with the English model of aparte-product-reader v1 bundled
(3.9 MB, `@aparte/product-reader-en/model`). `loadReader()` needs no argument and no network: Node reads the model from disk,
browsers fetch it from next to the module, and a bundled app passes the served file as `url`.
