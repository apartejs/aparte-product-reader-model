// @aparte/product-reader-en — what both entries share: the bundled model's address, and the loader they build.
// index.js (browsers, bundlers, workers) and index.node.js (Node) differ only in how they read the bundled model.
export { ProductReader, MODELS, MODEL_BASE_URL, createReader, fetchBytes, shortQuote, OPENINGS } from "./reader.js";
import { createReader, fetchBytes } from "./reader.js";

/** The language of the bundled model. */
export const language = "en";

/** Where the bundled model sits, next to this module. */
export const modelUrl = new URL("../model/product-reader-v1-en.bin", import.meta.url);

/**
 * Builds `loadReader` around `readBundled(fetch)`, the entry's way of reading the bundled model. Options: `model`
 * (the .bin bytes), `url` (where to fetch them), `verify` (check the SHA-256, default true), `wasm` (WebAssembly
 * engine, default true; false = plain JS, much slower), `fetch` (a fetch function). With neither `model` nor `url`,
 * the bundled model is used.
 */
export function loader(readBundled) {
  return async function loadReader({ model, url, verify = true, wasm = true, fetch: get } = {}) {
    const bytes = model ?? (url !== undefined ? await fetchBytes(url, get) : await readBundled(get));
    return createReader(bytes, language, { verify, wasm });
  };
}
