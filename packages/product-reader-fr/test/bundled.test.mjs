// @aparte/product-reader-fr with its bundled model: no download, in Node and through the portable entry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadReader, language, modelUrl } from "../src/index.node.js";

const PAGE = 'Plaid en laine. Lavage à la main uniquement, ne pas sécher en machine. Fabriqué au Portugal.';

test("loadReader() reads the bundled model from disk, with no network", async () => {
  const saved = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("the network was used"); };
  try {
    const reader = await loadReader();
    assert.equal(language, "fr");
    assert.equal(reader.language, "fr");
    const a = reader.ask(PAGE, 'Où est-il fabriqué ?');
    assert.equal(a.answered, true);
    assert.ok(a.passage.text.includes('Portugal'));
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
  assert.equal(reader.ask(PAGE, 'Où est-il fabriqué ?').answered, true);
});

test("the model export points at the bundled file", () => {
  assert.equal(import.meta.resolve("@aparte/product-reader-fr/model"), modelUrl.href);
});
