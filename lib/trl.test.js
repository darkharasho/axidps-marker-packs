const test = require("node:test");
const assert = require("node:assert");
const {trlPoints} = require("./trl.js");

function trl(floats, extra) {
  const b = new ArrayBuffer(8 + floats.length * 4 + (extra || 0));
  const v = new DataView(b);
  v.setInt32(0, 2, true);
  v.setInt32(4, 15, true);
  floats.forEach((f, i) => v.setFloat32(8 + i * 4, f, true));
  return b;
}

test("trlPoints reads triples and ignores a partial one", () => {
  assert.deepStrictEqual(trlPoints(trl([1, 2, 3, 4, 5, 6], 5)), [[1, 2, 3], [4, 5, 6]]);
});

test("trlPoints drops non-finite points and handles short input", () => {
  assert.deepStrictEqual(trlPoints(trl([1, 2, 3, NaN, 5, 6, 7, 8, 9])), [[1, 2, 3], [7, 8, 9]]);
  assert.deepStrictEqual(trlPoints(new ArrayBuffer(4)), []);
  assert.deepStrictEqual(trlPoints(new Uint8Array(trl([1, 2, 3]))), [[1, 2, 3]]);
});
