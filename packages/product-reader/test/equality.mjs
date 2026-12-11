// Parity with the reference model (PyTorch, float32): same answers on the questions of references.jsonl
// (invented product pages; published on Hugging Face next to the models).
//   node test/equality.mjs <references.jsonl> [folder with product-reader-v1-*.bin; default: the model packages beside this one]
// For every question: answered or not, same passage, same quote, same verdict and choice, confidence and choice probabilities within 1e-3. The WebAssembly engine on every question, the plain JS engine on the first 10.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadReader, MODELS } from "../src/index.js";

const [refsPath, dir] = process.argv.slice(2);
const modelFile = (language) => dir ? join(dir, MODELS[language].file) : new URL(`../../product-reader-${language}/model/${MODELS[language].file}`, import.meta.url);
const refs = readFileSync(refsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const TOL = 1e-3;
let failures = 0, checked = 0;

function compare(ref, got, engine) {
  const errs = [];
  const near = (a, b) => Math.abs(a - b) <= TOL;
  if (ref.confidence === null) {                     // empty page: nothing to read
    if (got.answered || got.candidate) errs.push("an answer on an empty page");
    checked++;
    if (errs.length) { failures++; console.log(`  ${engine} ${ref.language} ${ref.id}: ${errs.join("; ")}`); }
    return;
  }
  if (!near(ref.confidence, got.confidence)) errs.push(`confidence ${got.confidence} vs ${ref.confidence}`);
  const onEdge = Math.abs(ref.confidence - got.threshold) <= TOL;
  if (!onEdge && ref.answered !== got.answered) errs.push(`answered ${got.answered} vs ${ref.answered}`);
  if (ref.answered && got.answered) {
    if (got.passage.text !== ref.passage) errs.push(`passage "${got.passage.text}" vs "${ref.passage}"`);
    if (got.quote !== ref.quote) errs.push(`quote "${got.quote}" vs "${ref.quote}"`);
    if (got.choice.label !== ref.choice) errs.push(`choice ${got.choice.label} vs ${ref.choice}`);
    for (const k of Object.keys(ref.probabilities))
      if (!near(ref.probabilities[k], got.choice.probabilities[k])) errs.push(`p(${k}) ${got.choice.probabilities[k]} vs ${ref.probabilities[k]}`);
    if (got.verdict !== ref.verdict && !near(Math.max(...Object.values(ref.probabilities)), got.verdictThreshold ?? 0.9))
      errs.push(`verdict ${got.verdict} vs ${ref.verdict}`);
  }
  checked++;
  if (errs.length) { failures++; console.log(`  ${engine} ${ref.language} ${ref.id}: ${errs.join("; ")}`); }
}

for (const language of Object.keys(MODELS)) {
  const mine = refs.filter((r) => r.language === language);
  if (!mine.length) continue;
  const bytes = readFileSync(modelFile(language));
  const wasm = await loadReader({ language, model: bytes });
  const plain = await loadReader({ language, model: bytes, wasm: false });
  const t0 = performance.now();
  for (const r of mine) compare(r, wasm.ask(r.page, r.question), "wasm");
  const ms = (performance.now() - t0) / mine.length;
  for (const r of mine.slice(0, 10)) compare(r, plain.ask(r.page, r.question), "js");
  console.log(`${language}: ${mine.length} questions (${mine.filter((r) => r.answered).length} answered), ${Math.round(ms)} ms per question (WebAssembly, one core)`);
}
console.log(failures ? `FAILED: ${failures} of ${checked} answers differ` : `ok: ${checked} answers identical to the reference model`);
process.exit(failures ? 1 : 0);
