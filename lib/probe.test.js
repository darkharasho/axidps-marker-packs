const test = require("node:test");
const assert = require("node:assert");
const {allClear, makeProbe} = require("./probe.js");

test("all_clear_when_every_alpha_is_zero", () => {
  assert.strictEqual(allClear(new Uint8ClampedArray([9, 9, 9, 0, 1, 2, 3, 0])), true);
  assert.strictEqual(allClear(new Uint8ClampedArray(0)), true);
});

test("not_clear_when_one_alpha_is_set", () => {
  assert.strictEqual(allClear(new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 1])), false);
});

test("make_probe_needs_no_browser_until_called", () => {
  assert.strictEqual(typeof makeProbe(), "function");
});
