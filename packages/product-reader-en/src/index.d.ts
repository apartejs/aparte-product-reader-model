export * from "./reader.js";
import type { ProductReader } from "./reader.js";

export interface LoadOptions {
  /** The .bin bytes, if you read the model yourself. */
  model?: ArrayBuffer | ArrayBufferView;
  /**
   * Where to fetch the model. Default: the model bundled in this package (read from disk in Node, fetched from next
   * to the module elsewhere). In a bundled app, pass the served file, e.g. with Vite
   * `import url from "@aparte/product-reader-en/model?url"`.
   */
  url?: string | URL;
  /** Check the SHA-256 of the model (default true). */
  verify?: boolean;
  /** WebAssembly engine (default true); false = plain JavaScript, much slower. */
  wasm?: boolean;
  /** A fetch function (default: globalThis.fetch). */
  fetch?: (url: string | URL) => Promise<Response>;
}

/** The language of the bundled model. */
export declare const language: "en";
/** Where the bundled model sits, next to the module. */
export declare const modelUrl: URL;
/** Loads the reader of the bundled English model, unless `model` or `url` is given. */
export declare function loadReader(options?: LoadOptions): Promise<ProductReader>;
