// Unit tests without the model: the quote rule and the openings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { shortQuote, OPENINGS } from "../src/index.js";

const quote = (page, passage) => { const i = page.indexOf(passage); return shortQuote(page, i, i + passage.length); };

test("a short sentence is quoted whole", () => {
  const page = "Fabric: cotton.\n52\" dia., 18\" ht.\nLamp not included.";
  assert.equal(quote(page, "52\" dia.,"), "52\" dia., 18\" ht.");
});

test("a long sentence is cut to the clause, with an ellipsis", () => {
  const page = "This fashionable diaper bag features, a front large zippered pocket and three smaller pockets, a large back pocket with Velcro closure and a side pocket for extra storage.";
  assert.equal(quote(page, "Velcro closure"), "… a large back pocket with Velcro closure and a side pocket for extra storage.");
});

test("parentheses are kept whole", () => {
  const page = "Manufacturer: Iveco Model: STRALIS AD190S27 Acmar Z12454-MSA bitumen spreader, Steel tank, Total capacity 5500 litres (3500 litres bitumen; 2000 litres water), Bitumen heating via water boiler (diesel-fueled Acmar A17 burner), CompAir Luchard B95 compressor.";
  assert.equal(quote(page, "5500 litres"), "… Total capacity 5500 litres (3500 litres bitumen; 2000 litres water) …");
});

test("no punctuation: the passage and a few whole words", () => {
  const words = Array.from({ length: 60 }, (_, i) => `word${i}`);
  words[30] = "IP67";
  const q = quote(words.join(" "), "IP67");
  assert.equal(q, "… word22 word23 word24 word25 word26 word27 word28 word29 IP67 word31 word32 word33 word34 word35 word36 word37 word38 …");
});

test("openings exist for every verdict and language", () => {
  for (const lang of ["en", "fr"]) for (const k of ["yes", "no", "none"]) assert.ok(OPENINGS[lang][k].length >= 2);
});
