// GENERATED FILE — a verbatim copy of packages/product-reader/src/reader.d.ts, bundled here
// so that this package has no dependency. Edit the original, then run
// `npm run sync-runtime` from the repository root.

// Types of reader.js, shared by @aparte/product-reader and the model packages (verbatim copies).
export type Language = "en" | "fr";

export interface Passage {
  /** Position in the page string (JavaScript index), for highlighting. */
  start: number;
  end: number;
  text: string;
}

interface AnswerBase {
  /** Confidence that the page answers (the best passage against "nothing"). */
  confidence: number;
  /** Confidence needed to answer. */
  threshold: number;
  /** True if the page was longer than what the model reads (about 3,500 characters): the end was not read. */
  truncated: boolean;
  tokensRead: number;
  ms: number;
}

export interface Answered extends AnswerBase {
  answered: true;
  /** "yes" or "no" only when the model is sure (probability >= verdictThreshold), else null. */
  verdict: "yes" | "no" | null;
  /** The sentence of the page that holds the passage, kept short; never rewritten. */
  quote: string;
  passage: Passage;
  choice: { label: "yes" | "no" | "neutral"; probabilities: { yes: number; no: number; neutral: number } } | null;
}

export interface NotAnswered extends AnswerBase {
  answered: false;
  /** "not_sure": a passage was found but the confidence is below the threshold. */
  reason: "not_sure" | "nothing_found";
  candidate: Passage | null;
}

export type Answer = Answered | NotAnswered;

export declare class ProductReader {
  readonly language: Language;
  threshold: number;
  verdictThreshold: number;
  readonly maxTokens: number;
  ask(page: string, question: string, options?: { threshold?: number; verdictThreshold?: number }): Answer;
  /** The sentence to show: a rotating opening, then the quote; null if not answered. */
  format(answer: Answer, options?: { language?: Language }): string | null;
}

export declare function shortQuote(page: string, start: number, end: number): string;
export declare const OPENINGS: Record<Language, { yes: string[]; no: string[]; none: string[] }>;
export declare const MODELS: Record<Language, { file: string; bytes: number; sha256: string }>;
/** The model files on Hugging Face, at a pinned commit. */
export declare const MODEL_BASE_URL: string;
/** Builds a reader from the bytes of `language`'s model; its SHA-256 is checked unless `verify` is false. */
export declare function createReader(bytes: ArrayBuffer | ArrayBufferView, language: Language, options?: { verify?: boolean; wasm?: boolean }): Promise<ProductReader>;
/** Fetches a model file. */
export declare function fetchBytes(url: string | URL, fetch?: (url: string | URL) => Promise<Response>): Promise<ArrayBuffer>;
