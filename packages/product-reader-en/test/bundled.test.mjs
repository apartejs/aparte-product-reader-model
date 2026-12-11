// @aparte/product-reader-en with its bundled model: no download, in Node and through the portable entry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadReader, language, modelUrl } from "../src/index.node.js";

const PAGE = 'Trail Lite 2 tent. Sleeps two people. Weight: 1.9 kg with poles and stakes. Waterproof flysheet with taped seams (3000 mm).';

test("loadReader() reads the bundled model from disk, with no network", async () => {
  const saved = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("the network was used"); };
  try {
    const reader = await loadReader();
    assert.equal(language, "en");
    assert.equal(reader.language, "en");
    const a = reader.ask(PAGE, 'How much does it weigh?');
    assert.equal(a.answered, true);
    assert.ok(a.passage.text.includes('1.9 kg'));
  } finally {
    globalThis.fetch = saved;
  }
});

test("the portable entry fetches the bundled model from next to the module", async () => {
  const { loadReader: portable } = await import("../src/index.js");
  const fetched = [];
  const get = async (url) => { fetched.push(String(url)); return new Response(readFileSync(fileURLToPath(url))); };
  const reader = await portable({ fetch: get });
  assert.deepEqual(fetched, [String(modelUrl)]);
  assert.equal(reader.ask(PAGE, 'How much does it weigh?').answered, true);
});

test("the model export points at the bundled file", () => {
  assert.equal(import.meta.resolve("@aparte/product-reader-en/model"), modelUrl.href);
});
