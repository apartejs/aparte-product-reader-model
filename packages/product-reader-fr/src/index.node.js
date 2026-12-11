// @aparte/product-reader-fr — the Node entry, picked by the "node" export condition.
//
// Same API as the portable entry (index.js); the only difference is that the bundled model is read from the file
// system instead of fetched, so it works with no server and no network.
export { ProductReader, MODELS, MODEL_BASE_URL, createReader, fetchBytes, shortQuote, OPENINGS, language, modelUrl } from "./common.js";
import { modelUrl, fetchBytes, loader } from "./common.js";

async function readBundled(get) {
  if (modelUrl.protocol !== "file:") return fetchBytes(modelUrl, get);
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  return readFile(fileURLToPath(modelUrl));
}

/** Loads the reader. No `model` and no `url` = the bundled model, read from disk. */
export const loadReader = loader(readBundled);
