const test = require("node:test");
const assert = require("node:assert/strict");
const { initialExamples, confirmExamples, transferExamples } = require("../assumptions.js");

const fields = ["price", "resale", "insurance", "tradeInValue", "apr", "engine"].map((key) => ({ key }));
const sample = { price: 38000, resale: 22000, insurance: 1650, tradeInValue: 0, apr: null, engine: "gas" };

test("legacy plans retain example flags for unchanged presets, including zero and choices", () => {
  const values = { ...sample, price: 42000 };
  assert.deepEqual(initialExamples(fields, sample, values, { price: 42000 }), ["resale", "insurance", "tradeInValue", "engine"]);
});

test("confirmed example inputs stay confirmed on reload and restored defaults are flagged", () => {
  const saved = { ...sample, insurance: "bad", exampleFields: ["resale"] };
  assert.deepEqual(initialExamples(fields, sample, sample, saved), ["resale", "insurance"]);
  assert.deepEqual(confirmExamples(["price", "insurance"], ["price"]), ["insurance"]);
  assert.deepEqual(initialExamples(fields, sample, sample, {}), ["price", "resale", "insurance", "tradeInValue", "engine"]);
});

test("copying assumptions transfers their review state, including examples unlike the destination's default", () => {
  const copied = transferExamples(["price", "insurance"], ["resale"], ["price", "resale"]);
  assert.deepEqual(copied, ["insurance", "resale"]);
  const values = { ...sample, resale: 14000 };
  assert.deepEqual(initialExamples(fields, sample, values, { ...values, exampleFields: copied }), ["resale", "insurance"]);
});
