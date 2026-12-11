// @aparte/product-reader — answers a shopper's question from the product page, on the device.
//
//   import { loadReader } from "@aparte/product-reader";
//   const reader = await loadReader({ language: "en" });       // downloads the model once (3.9 MB), checks its hash
//   const answer = reader.ask(pageText, "Is it suitable for a baby?");
//   if (answer.answered) console.log(reader.format(answer));   // According to the page, no: "Not suitable for …"
//
// The model finds the passage of the page that answers, and says yes or no only when it is sure. The answer is a
// quote of the page, never rewritten. When the page does not say, it says nothing (answered: false).

import { Lecteur } from "./engine.js";
import { EtatsWasm } from "./engine_wasm.js";
import { KERNELS_BASE64 } from "./kernels.js";
import { shortQuote, OPENINGS, quoteMarks } from "./quote.js";

export { shortQuote, OPENINGS };

export const MODEL_BASE_URL = "https://huggingface.co/apartejs/aparte-product-reader/resolve/467fd9be4912190fead37cdd689555deb7cf7c8b/";

export const MODELS = {
  en: { file: "product-reader-v1-en.bin", bytes: 3868826, sha256: "27b363fbca517900749542a9fffaa350f9cfd4e0be1d1f37e521067380b32e82" },
  fr: { file: "product-reader-v1-fr.bin", bytes: 3869123, sha256: "af4c6df432d52d6a286fce8d62e8bbc602f7ed48c4bc3f229206713666aab248" },
};

const LABELS = { oui: "yes", non: "no", neutre: "neutral" };

function kernels() {
  const s = atob(KERNELS_BASE64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function sha256(buffer) {
  const d = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", buffer));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

function toArrayBuffer(x) {
  if (x instanceof ArrayBuffer) return x;
  if (ArrayBuffer.isView(x)) return x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength);
  throw new TypeError("model must be an ArrayBuffer or a typed array");
}

/**
 * Loads a reader. By default the model of `language` is downloaded from Hugging Face and its SHA-256 is checked.
 * Options: `model` (the .bin bytes, if you host or bundle it yourself), `url` (where to download it), `verify`
 * (check the hash of a known model, default true), `wasm` (WebAssembly engine, default true; false = plain JS,
 * much slower), `fetch` (a fetch function).
 */
export async function loadReader({ language = "en", model, url, verify = true, wasm = true, fetch: get } = {}) {
  const info = MODELS[language];
  if (!info) throw new Error(`unknown language "${language}" (known: ${Object.keys(MODELS).join(", ")})`);
  let buffer;
  if (model) buffer = toArrayBuffer(model);
  else {
    const from = url ?? MODEL_BASE_URL + info.file;
    const response = await (get ?? globalThis.fetch)(from);
    if (!response.ok) throw new Error(`could not download the model: ${from} (${response.status})`);
    buffer = await response.arrayBuffer();
  }
  if (verify) {
    const h = await sha256(buffer);
    if (h !== info.sha256) throw new Error(`the model does not match ${info.file} (sha256 ${h}); pass verify: false to use another model`);
  }
  const lecteur = new Lecteur(buffer);
  const engine = wasm ? await EtatsWasm.creer(lecteur, kernels()) : lecteur.modele;
  return new ProductReader(lecteur, engine, language);
}

export class ProductReader {
  constructor(lecteur, engine, language) {
    this.lecteur = lecteur;
    this.engine = engine;
    this.language = language;
    /** Confidence needed to answer, set so that the model invents an answer for at most 5 % of the questions the page does not answer (test set). */
    this.threshold = lecteur.seuil;
    /** Probability needed to say yes or no; below it the quote comes without a verdict. */
    this.verdictThreshold = 0.9;
    /** Tokens read (question and page); a longer page is cut (answer.truncated): pass the product block, not the whole page. */
    this.maxTokens = lecteur.h.config.max_len;
    this._turn = {};
    lecteur.seuil = -Infinity;                   // the engine always returns its best passage; ask() decides
  }

  /**
   * Answers `question` from `page` (plain text). Returns
   *   { answered: true, verdict: "yes" | "no" | null, quote, passage: { start, end, text }, choice, confidence, … }
   * or { answered: false, reason: "not_sure" | "nothing_found", candidate, confidence, … }.
   * `passage.start` and `passage.end` are positions in `page` (JavaScript string indices), for highlighting.
   * The model reads about 3,500 characters of the page; `truncated` says that the end was not read.
   */
  ask(page, question, { threshold = this.threshold, verdictThreshold = this.verdictThreshold } = {}) {
    const r = this.lecteur.repondre(page, question, this.engine, { ecrire: false });
    const best = r.meilleur;
    const base = { confidence: r.ecart, threshold, truncated: r.lecture.tronquee, tokensRead: r.lecture.tokens, ms: r.ms };
    const passage = best ? { start: best.debut, end: best.fin, text: best.texte } : null;
    if (!best || !(r.ecart >= threshold)) {
      return { answered: false, reason: best ? "not_sure" : "nothing_found", candidate: passage, ...base };
    }
    let choice = null, verdict = null;
    if (r.choix) {
      const names = this.lecteur.t2.noms_choix;
      const probabilities = Object.fromEntries(names.map((n, i) => [LABELS[n], r.choix.probs[i]]));
      choice = { label: LABELS[r.choix.nom], probabilities };
      if ((choice.label === "yes" || choice.label === "no") && probabilities[choice.label] >= verdictThreshold) verdict = choice.label;
    }
    return { answered: true, verdict, quote: shortQuote(page, best.debut, best.fin), passage, choice, ...base };
  }

  /** The sentence to show: a rotating opening, then the quote. null if the reader did not answer. */
  format(answer, { language = this.language } = {}) {
    if (!answer.answered) return null;
    const kind = answer.verdict ?? "none", list = (OPENINGS[language] ?? OPENINGS.en)[kind];
    const k = (this._turn[kind] = ((this._turn[kind] ?? -1) + 1) % list.length);
    return `${list[k]} ${quoteMarks(language, answer.quote)}`;
  }
}
