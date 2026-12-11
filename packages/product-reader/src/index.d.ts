export * from "./reader.js";
import type { Language, ProductReader } from "./reader.js";

export interface LoadOptions {
  /** Language of the model, "en" (default) or "fr". */
  language?: Language;
  /** The .bin bytes, if you host or bundle the model yourself. */
  model?: ArrayBuffer | ArrayBufferView;
  /** Where to fetch the model (default: Hugging Face, apartejs/aparte-product-reader, a pinned commit). */
  url?: string | URL;
  /** Check the SHA-256 of the model (default true). */
  verify?: boolean;
  /** WebAssembly engine (default true); false = plain JavaScript, much slower. */
  wasm?: boolean;
  /** A fetch function (default: globalThis.fetch). */
  fetch?: (url: string | URL) => Promise<Response>;
}

/** Loads a reader: the model of `language`, downloaded from Hugging Face unless `model` or `url` is given. */
export declare function loadReader(options?: LoadOptions): Promise<ProductReader>;
