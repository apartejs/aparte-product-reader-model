// API tests of the runtime with the real models, read from the model packages beside it (product-reader-en, -fr).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadReader, MODELS } from "../src/index.js";

const model = (lang) => readFileSync(new URL(`../../product-reader-${lang}/model/${MODELS[lang].file}`, import.meta.url));

const PAGE = "Trail Lite 2 tent. Sleeps two people. Weight: 1.9 kg with poles and stakes. Waterproof flysheet with taped seams (3000 mm). Packed size 45 x 15 cm. Two doors and two vestibules. Colour: forest green.";

test("answers from the page, with a quote and the passage position", async () => {
  const reader = await loadReader({ language: "en", model: model("en") });
  const a = reader.ask(PAGE, "How much does it weigh?");
  assert.equal(a.answered, true);
  assert.ok(a.passage.text.includes("1.9 kg"));
  assert.equal(PAGE.slice(a.passage.start, a.passage.end), a.passage.text);
  assert.ok(a.quote.includes(a.passage.text));
  assert.match(reader.format(a), /"/);
});

test("a wrong model is refused, unless verify is false", async () => {
  await assert.rejects(loadReader({ language: "en", model: model("fr") }), /does not match/);
  const reader = await loadReader({ language: "en", model: model("fr"), verify: false });
  assert.equal(typeof reader.ask(PAGE, "Colour?").answered, "boolean");
});

test("the threshold can be raised until it never answers", async () => {
  const reader = await loadReader({ language: "en", model: model("en") });
  const a = reader.ask(PAGE, "How much does it weigh?", { threshold: 1e9 });
  assert.equal(a.answered, false);
  assert.equal(a.reason, "not_sure");
  assert.ok(a.candidate);
  assert.equal(reader.format(a), null);
});

test("an empty page answers nothing", async () => {
  const reader = await loadReader({ language: "en", model: model("en") });
  const a = reader.ask("", "Is it waterproof?");
  assert.equal(a.answered, false);
  assert.equal(a.reason, "nothing_found");
});

test("without a model, it fetches the language's file from Hugging Face", async () => {
  const fetched = [];
  const get = async (url) => { fetched.push(String(url)); return new Response(model("fr")); };
  const reader = await loadReader({ language: "fr", fetch: get });
  assert.match(fetched[0], /^https:\/\/huggingface\.co\/apartejs\/aparte-product-reader\/resolve\/[0-9a-f]{40}\/product-reader-v1-fr\.bin$/);
  assert.equal(reader.language, "fr");
});
