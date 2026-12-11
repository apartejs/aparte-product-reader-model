// @aparte/product-reader — answers a shopper's question from the product page, on the device.
//
// This package is the runtime alone: it downloads the model of the language you ask for from Hugging Face (a
// pinned commit) and checks its SHA-256. To have the model in the package, with no download, install
// @aparte/product-reader-en or @aparte/product-reader-fr instead: same runtime, one model bundled.
//
//   import { loadReader } from "@aparte/product-reader";
//   const reader = await loadReader({ language: "en" });       // "en" or "fr"
//   const answer = reader.ask(pageText, "Is it suitable for a baby?");
//   if (answer.answered) console.log(reader.format(answer));   // According to the page, no: "Not suitable for …"
//
// The model finds the passage of the page that answers, and says yes or no only when it is sure. The answer is a
// quote of the page, never rewritten. When the page does not say, it says nothing (answered: false).
export { ProductReader, MODELS, MODEL_BASE_URL, createReader, fetchBytes, shortQuote, OPENINGS } from "./reader.js";
import { MODELS, MODEL_BASE_URL, createReader, fetchBytes } from "./reader.js";

/**
 * Loads a reader. Options: `language` ("en" or "fr"), `model` (the .bin bytes), `url` (where to fetch them; default
 * Hugging Face), `verify` (check the SHA-256, default true), `wasm` (default true), `fetch` (a fetch function).
 */
export async function loadReader({ language = "en", model, url, verify = true, wasm = true, fetch: get } = {}) {
  const info = MODELS[language];
  if (!info) throw new Error(`unknown language "${language}" (known: ${Object.keys(MODELS).join(", ")})`);
  const bytes = model ?? (await fetchBytes(url ?? MODEL_BASE_URL + info.file, get));
  return createReader(bytes, language, { verify, wasm });
}
