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

function png(w, h) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  return b;
}
const fakeFetch = (bytes) => async () => ({ok: true, arrayBuffer: async () => bytes.buffer.slice(0)});

test("no_subtle_keeps_size_and_blank_with_null_hash", async () => {
  const p = makeProbe({fetch: fakeFetch(png(1, 1)), subtle: null, decode: async () => new Uint8ClampedArray([0, 0, 0, 0])});
  assert.deepStrictEqual(await p("a/b.png"), {w: 1, h: 1, blank: true, hash: null});
});

test("digest_throw_gives_null_hash_only", async () => {
  const p = makeProbe({fetch: fakeFetch(png(2, 1)), subtle: {digest: async () => { throw new Error("no"); }}, decode: async () => new Uint8ClampedArray(8)});
  assert.deepStrictEqual(await p("a.png"), {w: 2, h: 1, blank: true, hash: null});
});

test("decode_throw_keeps_size_and_hash", async () => {
  const p = makeProbe({fetch: fakeFetch(png(64, 32)), subtle: {digest: async () => new Uint8Array([1, 255]).buffer}, decode: async () => { throw new Error("bad"); }});
  assert.deepStrictEqual(await p("a.png"), {w: 64, h: 32, blank: false, hash: "01ff"});
});

test("not_a_png_is_unknown", async () => {
  const p = makeProbe({fetch: fakeFetch(new Uint8Array(40)), subtle: null});
  assert.strictEqual(await p("a.png"), null);
});
