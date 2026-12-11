// @aparte/product-reader-fr — the runtime plus the French model (3.9 MB), ready to use with no configuration.
//
//   import { loadReader } from "@aparte/product-reader-fr";
//   const reader = await loadReader();                         // the bundled model, its SHA-256 checked
//   const answer = reader.ask(pageText, "Ça convient à un bébé ?");
//   if (answer.answered) console.log(reader.format(answer));   // D'après la fiche, non : « Ne convient pas aux enfants … »
//
// This is the portable entry: it fetches the model, and imports nothing that a browser bundler cannot resolve. Node
// picks index.node.js instead (the "node" condition), which reads the bundled file straight from disk.
//
// A bundler rewrites neither `import.meta.url` nor the model's path, so once your app is bundled the default URL no
// longer points at the package: serve the `.bin` yourself and pass it in — `loadReader({ url })`, or with Vite
// `import url from "@aparte/product-reader-fr/model?url"`. See the README.
export { ProductReader, MODELS, MODEL_BASE_URL, createReader, fetchBytes, shortQuote, OPENINGS, language, modelUrl } from "./common.js";
import { modelUrl, fetchBytes, loader } from "./common.js";

/** Loads the reader once per call. No `model` and no `url` = the bundled model. */
export const loadReader = loader((get) => fetchBytes(modelUrl, get));
