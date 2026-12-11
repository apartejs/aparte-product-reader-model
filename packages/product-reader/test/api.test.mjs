// API tests with the real models; they run when PRODUCT_READER_MODELS names a folder holding product-reader-v1-*.bin
// (the CI downloads them from Hugging Face), and are skipped otherwise.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadReader, MODELS } from "../src/index.js";

const dir = process.env.PRODUCT_READER_MODELS;
const skip = !dir || !existsSync(join(dir, MODELS.en.file)) ? "PRODUCT_READER_MODELS not set" : false;
const model = (lang) => readFileSync(join(dir, MODELS[lang].file));

const PAGE = "Trail Lite 2 tent. Sleeps two people. Weight: 1.9 kg with poles and stakes. Waterproof flysheet with taped seams (3000 mm). Packed size 45 x 15 cm. Two doors and two vestibules. Colour: forest green.";

test("answers from the page, with a quote and the passage position", { skip }, async () => {
  const reader = await loadReader({ language: "en", model: model("en") });
  const a = reader.ask(PAGE, "How much does it weigh?");
  assert.equal(a.answered, true);
  assert.ok(a.passage.text.includes("1.9 kg"));
  assert.equal(PAGE.slice(a.passage.start, a.passage.end), a.passage.text);
  assert.ok(a.quote.includes(a.passage.text));
  assert.match(reader.format(a), /"/);
});

test("a wrong model is refused, unless verify is false", { skip }, async () => {
  await assert.rejects(loadReader({ language: "en", model: model("fr") }), /does not match/);
  const reader = await loadReader({ language: "en", model: model("fr"), verify: false });
  assert.equal(typeof reader.ask(PAGE, "Colour?").answered, "boolean");
});

test("the threshold can be raised until it never answers", { skip }, async () => {
  const reader = await loadReader({ language: "en", model: model("en") });
  const a = reader.ask(PAGE, "How much does it weigh?", { threshold: 1e9 });
  assert.equal(a.answered, false);
  assert.equal(a.reason, "not_sure");
  assert.ok(a.candidate);
  assert.equal(reader.format(a), null);
});

test("an empty page answers nothing", { skip }, async () => {
  const reader = await loadReader({ language: "en", model: model("en") });
  const a = reader.ask("", "Is it waterproof?");
  assert.equal(a.answered, false);
  assert.equal(a.reason, "nothing_found");
});
