const test = require("node:test");
const assert = require("node:assert");
const {parseXml} = require("./xml.js");
const {readPack, guidOf} = require("./pack.js");
const {trlMap} = require("./trl.js");

test("merges_categories_across_files", () => {
  const a = parseXml("<OverlayData><MarkerCategory name=\"a\"><MarkerCategory name=\"b\"/></MarkerCategory></OverlayData>");
  const b = parseXml("<OverlayData><MarkerCategory name=\"A\"><MarkerCategory name=\"c\"/></MarkerCategory></OverlayData>");
  const {cats} = readPack([a, b]);
  assert.deepStrictEqual(cats.get("a").children, ["a.b", "a.c"]);
  assert.strictEqual(cats.get("a.b").parent, "a");
  assert.strictEqual(cats.get("a").parent, null);
});

test("inherits_attributes", () => {
  const d = parseXml("<OverlayData><MarkerCategory name=\"a\" iconSize=\"2\" behavior=\"3\" DisplayName=\"Aa\" IsHidden=\"true\"><MarkerCategory name=\"b\" iconSize=\"0.5\"/></MarkerCategory><POIs><POI type=\"a.b\" alpha=\"0.4\" MapID=\"15\" xpos=\"1\" ypos=\"2\" zpos=\"x\"/></POIs></OverlayData>");
  const {cats, pois} = readPack([d]);
  assert.strictEqual(pois.length, 1);
  assert.deepStrictEqual(pois[0].attrs, {iconsize: "0.5", behavior: "3", alpha: "0.4", mapid: "15", xpos: "1", ypos: "2", zpos: "x"});
  assert.strictEqual(pois[0].map, 15);
  assert.deepStrictEqual(pois[0].pos, [1, 2, 0]);
  assert.strictEqual(cats.get("a").display, "Aa");
  assert.strictEqual(cats.get("a").hidden, true);
  assert.strictEqual(cats.get("a.b").hidden, false);
});

test("poi_without_category_still_loads", () => {
  const d = parseXml("<OverlayData><POIs><POI type=\"zz.unknown\" mapid=\"1\"/><POI/></POIs></OverlayData>");
  const {cats, pois} = readPack([d]);
  assert.strictEqual(pois.length, 2);
  assert.strictEqual(pois[0].cat, "zz.unknown");
  assert.ok(cats.has("zz") && cats.has("zz.unknown"));
  assert.strictEqual(cats.get("zz.unknown").hidden, false);
  assert.deepStrictEqual(cats.get("zz").children, ["zz.unknown"]);
  assert.strictEqual(pois[1].map, null);
});

test("category_flags_and_trails", () => {
  const d = parseXml("<OverlayData><MarkerCategory name=\"s\" isSeparator=\"1\" defaultToggle=\"false\"/><POIs><Trail type=\"s\" trailData=\"t.trl\" guid=\"g1\"/><Route/></POIs></OverlayData>");
  const {cats, trails} = readPack([d]);
  assert.strictEqual(cats.get("s").separator, true);
  assert.strictEqual(cats.get("s").defaultOn, false);
  assert.strictEqual(trails[0].file, "t.trl");
  assert.strictEqual(trails[0].guid, "g1");
  assert.strictEqual(trails[0].map, null);
});

test("deep_nesting_does_not_overflow", () => {
  const n = 50000;
  const d = parseXml("<OverlayData>" + "<MarkerCategory name=\"x\">".repeat(n) + "</OverlayData>");
  const {cats} = readPack([d]);
  assert.ok(cats.size > 0);
});

test("trl_header_map", () => {
  const b = new Uint8Array([0, 0, 0, 0, 15, 0, 0, 0, 1, 2, 3, 4]).buffer;
  assert.strictEqual(trlMap(b), 15);
  assert.strictEqual(trlMap(new ArrayBuffer(4)), null);
});

test("guid_fallback_is_stable", () => {
  assert.strictEqual(guidOf({guid: "abc"}, "k"), "abc");
  const g = guidOf({}, "pack|a.b|1|2|3");
  assert.strictEqual(g, guidOf({}, "pack|a.b|1|2|3"));
  assert.notStrictEqual(g, guidOf({}, "pack|a.b|1|2|4"));
  assert.match(g, /^h[0-9a-f]{8}$/);
  assert.strictEqual(guidOf({}, ""), "h811c9dc5");
});
