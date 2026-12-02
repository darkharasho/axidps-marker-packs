const test = require("node:test");
const assert = require("node:assert");
const {indexPack} = require("./indexer.js");
const store = require("./store.js");

// An in-memory stand-in for axidps.files: same one-level list, same errors.
function fakeFiles(initial) {
  const m = new Map();
  const enc = new TextEncoder();
  const bytesOf = (d) => {
    if (typeof d === "string") return enc.encode(d);
    if (d instanceof ArrayBuffer) return new Uint8Array(d.slice(0));
    if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
    throw new Error("bad data");
  };
  const check = (path) => {
    if (typeof path !== "string") throw new Error("bad request");
    const names = path.replace(/\/$/, "").split("/");
    if (names.length < 1 || names.length > 8 || path.length > 240 || names.some((n) => n.length < 1 || n.length > 100)) throw new Error("bad path");
    return names.join("/");
  };
  const inArchive = (p) => /\.(taco|zip)\//.test(p);
  const fake = {
    files: m,
    async list(dir) {
      const d = dir === "" ? "" : check(dir);
      const pre = d === "" ? "" : d + "/";
      const seen = new Map();
      for (const [p, b] of m) {
        if (!p.startsWith(pre)) continue;
        const rest = p.slice(pre.length);
        const i = rest.indexOf("/");
        const name = i < 0 ? rest : rest.slice(0, i);
        if (i < 0) seen.set(name, {name, size: b.length, dir: false, modified: 0});
        else if (!seen.has(name)) seen.set(name, {name, size: 0, dir: true, modified: 0});
      }
      if (d !== "" && seen.size === 0) throw new Error("not found");
      return [...seen.values()];
    },
    async stat(path) {
      const p = check(path);
      if (!m.has(p)) throw new Error("not found");
      return {name: p.split("/").pop(), size: m.get(p).length, dir: false, modified: 0};
    },
    async read(path, as) {
      const p = check(path);
      if (!m.has(p)) throw new Error("not found");
      const b = m.get(p);
      return as === "text" ? new TextDecoder().decode(b) : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    },
    async write(path, data) {
      const p = check(path);
      if (inArchive(p)) throw new Error("bad path");
      const b = bytesOf(data);
      if (b.length > 8 * 1024 * 1024) throw new Error("too big");
      m.set(p, b);
      return true;
    },
    async remove(path) {
      const p = check(path);
      let hit = false;
      for (const k of [...m.keys()]) if (k === p || k.startsWith(p + "/")) { m.delete(k); hit = true; }
      if (!hit) throw new Error("not found");
      return true;
    },
  };
  for (const [p, d] of Object.entries(initial || {})) m.set(p, bytesOf(d));
  return fake;
}

const trl = (map) => {
  const b = new ArrayBuffer(16);
  const v = new DataView(b);
  v.setInt32(0, 1, true);
  v.setInt32(4, map, true);
  return b;
};
const xml = (body) => "<OverlayData><MarkerCategory name=\"a\"/><POIs>" + body + "</POIs></OverlayData>";
const poi = (map, x, extra) => "<POI type=\"a\" MapID=\"" + map + "\" xpos=\"" + x + "\" ypos=\"0\" zpos=\"0\" " + (extra || "") + "/>";
const json = async (f, p) => JSON.parse(await f.read(p, "text"));

test("resolves_paths_case_and_slashes", async () => {
  const f = fakeFiles({
    "packs/p.taco/data/icons/chest.png": "x",
    "packs/p.taco/a.xml": xml(poi(15, 1, "iconFile=\"Data\\Icons\\Chest.PNG\" texture=\"missing\\x.png\"")),
  });
  await indexPack(f, "p");
  const m = await json(f, "index/p/m15.json");
  assert.strictEqual(m.pois[0].a.iconfile, "packs/p.taco/data/icons/chest.png");
  assert.strictEqual(m.pois[0].a.texture, "missing\\x.png");
  assert.match(m.pois[0].g, /^p:/);
});

test("indexes_by_map", async () => {
  const f = fakeFiles({
    "packs/p.taco/a.xml": xml(poi(15, 1) + poi(15, 2) + poi(50, 3) + poi("", 4)) +
      "",
    "packs/p.taco/b.xml": "<OverlayData><POIs><Trail type=\"a\" trailData=\"Trails\\t.trl\"/><Trail type=\"a\" trailData=\"nope.trl\"/></POIs></OverlayData>",
    "packs/p.taco/trails/t.trl": new Uint8Array(trl(15)),
    "packs/p.taco/readme.txt": "not parsed",
  });
  const r = await indexPack(f, "p");
  assert.deepStrictEqual(r.maps, {15: {icons: 2, trails: 1}, 50: {icons: 1, trails: 0}});
  assert.strictEqual(r.cats, 1);
  const m15 = await json(f, "index/p/m15.json");
  assert.strictEqual(m15.pois.length, 2);
  assert.strictEqual(m15.trails.length, 1);
  assert.strictEqual(m15.trails[0].f, "packs/p.taco/trails/t.trl");
  assert.deepStrictEqual(Object.keys(m15.pois[0]).sort(), ["a", "c", "g", "p"]);
  assert.deepStrictEqual(Object.keys(m15.trails[0]).sort(), ["a", "c", "f", "g", "t"]);
  assert.strictEqual((await json(f, "index/p/m50.json")).pois.length, 1);
  const cats = await json(f, "index/p/cats.json");
  assert.deepStrictEqual(Object.keys(cats[0]).sort(), ["children", "defaultOn", "display", "festival", "hidden", "parent", "path", "separator"]);
  const meta = await json(f, "index/p/meta.json");
  assert.strictEqual(meta.maps[15].parts, 1);
  assert.ok(meta.built > 0);
});

test("cats_carry_resolved_festival", async () => {
  const f = fakeFiles({
    "packs/p.taco/a.xml": "<OverlayData>" +
      "<MarkerCategory name=\"fest\" Festival=\"Halloween,Wintersday\">" +
        "<MarkerCategory name=\"kid\"/>" +
        "<MarkerCategory name=\"own\" festival=\" DragonBash \"/>" +
      "</MarkerCategory>" +
      "<MarkerCategory name=\"plain\"/>" +
      "</OverlayData>",
  });
  await indexPack(f, "p");
  const cats = await json(f, "index/p/cats.json");
  const by = Object.fromEntries(cats.map((c) => [c.path, c.festival]));
  assert.strictEqual(by["fest"], "halloween,wintersday");
  assert.strictEqual(by["fest.kid"], "halloween,wintersday");
  assert.strictEqual(by["fest.own"], "dragonbash");
  assert.strictEqual(by["plain"], null);
});

test("yields_between_files", async () => {
  const f = fakeFiles({
    "packs/p.taco/a.xml": xml(poi(1, 1)),
    "packs/p.taco/sub/b.xml": xml(poi(1, 2)),
    "packs/p.taco/c.XML": xml(poi(1, 3)),
  });
  const seen = [];
  await indexPack(f, "p", {onProgress: (e) => seen.push(e.done)});
  assert.deepStrictEqual(seen, [1, 2, 3]);
});

test("reindex_drops_old_maps", async () => {
  const f = fakeFiles({"packs/p.taco/a.xml": xml(poi(15, 1) + poi(50, 2))});
  await indexPack(f, "p");
  assert.ok(f.files.has("index/p/m50.json"));
  f.files.set("packs/p.taco/a.xml", new TextEncoder().encode(xml(poi(15, 1))));
  await indexPack(f, "p");
  assert.ok(f.files.has("index/p/m15.json"));
  assert.ok(!f.files.has("index/p/m50.json"));
});

test("splits_big_maps_into_parts", async () => {
  const body = Array.from({length: 40}, (_, i) => poi(15, i)).join("");
  const f = fakeFiles({"packs/p.taco/a.xml": xml(body)});
  const r = await indexPack(f, "p", {maxBytes: 1500});
  assert.strictEqual(r.maps[15].icons, 40);
  const meta = await json(f, "index/p/meta.json");
  const n = meta.maps[15].parts;
  assert.ok(n > 2);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const name = "index/p/" + (i === 0 ? "m15.json" : "m15." + i + ".json");
    assert.ok(f.files.get(name).length <= 1500);
    total += (await json(f, name)).pois.length;
  }
  assert.strictEqual(total, 40);
  // a rebuild that fits in one part removes the extra parts
  await indexPack(f, "p");
  assert.ok(!f.files.has("index/p/m15.1.json"));
  assert.strictEqual((await json(f, "index/p/meta.json")).maps[15].parts, 1);
});

test("two_packs_do_not_collide", async () => {
  const f = fakeFiles({"packs/p.taco/a.xml": xml(poi(15, 1)), "packs/q.taco/a.xml": xml(poi(15, 1))});
  await indexPack(f, "p");
  await indexPack(f, "q");
  const p = await json(f, "index/p/m15.json");
  const q = await json(f, "index/q/m15.json");
  assert.notStrictEqual(p.pois[0].g, q.pois[0].g);
});

test("inbox_round_trip", async () => {
  const f = fakeFiles();
  assert.deepStrictEqual(await store.takeInbox(f), []);
  await store.postInbox(f, {n: 1});
  await new Promise((r) => setTimeout(r, 3));
  await store.postInbox(f, {n: 2});
  f.files.set("inbox/0-bad.json", new TextEncoder().encode("{nope"));
  assert.deepStrictEqual(await store.takeInbox(f), [{n: 1}, {n: 2}]);
  assert.deepStrictEqual(await store.takeInbox(f), []);
  assert.ok(![...f.files.keys()].some((k) => k.startsWith("inbox/")));
});

test("status_rev_increases_and_json_helpers", async () => {
  const f = fakeFiles();
  assert.deepStrictEqual(await store.readStatus(f), {rev: 0});
  const a = await store.writeStatus(f, {x: 1});
  const b = await store.writeStatus(f, {y: 2, rev: 0});
  assert.strictEqual(a.rev, 1);
  assert.strictEqual(b.rev, 2);
  assert.deepStrictEqual(await store.readStatus(f), {rev: 2, x: 1, y: 2});
  assert.strictEqual(await store.readJson(f, "nothing.json", "fb"), "fb");
  await store.writeJson(f, "d.json", {a: 1});
  assert.deepStrictEqual(await store.readJson(f, "d.json", null), {a: 1});
});

test("list_deep_walks_folders_and_skips_index", async () => {
  const f = fakeFiles({"packs/p.taco/a/b.xml": "x", "packs/p.taco/c.xml": "x", "index/p/m1.json": "x", "state.json": "x"});
  assert.deepStrictEqual(await store.listDeep(f, "packs/p.taco/"), ["packs/p.taco/a/b.xml", "packs/p.taco/c.xml"]);
  assert.deepStrictEqual(await store.listDeep(f, ""), ["packs/p.taco/a/b.xml", "packs/p.taco/c.xml", "state.json"]);
});

const kindsMod = require("./kinds.js");
const catXml = (body) => "<OverlayData><MarkerCategory name=\"a\"><MarkerCategory name=\"chests\"/></MarkerCategory><POIs>" + body + "</POIs></OverlayData>";

test("records_kinds_modes_and_blank_images", async () => {
  const saved = Object.assign({}, kindsMod.OVERRIDES);
  kindsMod.OVERRIDES.hashkeep = "keep";
  try {
    const poiIn = (type, icon, x) => "<POI type=\"" + type + "\" MapID=\"15\" xpos=\"" + x + "\" ypos=\"0\" zpos=\"0\" iconFile=\"" + icon + "\"/>";
    const trailIn = (tex) => "<Trail type=\"a\" trailData=\"t.trl\"" + (tex ? " texture=\"" + tex + "\"" : "") + "/>";
    const f = fakeFiles({
      "packs/p.taco/Data/wp.png": "x", "packs/p.taco/blank.png": "x", "packs/p.taco/x.png": "x", "packs/p.taco/keep.png": "x",
      "packs/p.taco/tw_trail_foot.png": "x", "packs/p.taco/fire.png": "x",
      "packs/p.taco/t.trl": new Uint8Array(trl(15)),
      "packs/p.taco/a.xml": catXml(poiIn("a", "Data/wp.png", 1) + poiIn("a", "blank.png", 2) + poiIn("a.chests", "x.png", 3) + poiIn("a", "keep.png", 4) +
        trailIn("tw_trail_foot.png") + trailIn("fire.png") + trailIn("")),
    });
    const calls = [];
    const probe = async (path) => {
      calls.push(path);
      if (path.endsWith("blank.png")) return {w: 64, h: 64, blank: true, hash: "b"};
      if (path.endsWith("keep.png")) return {w: 64, h: 64, blank: false, hash: "hashkeep"};
      return {w: 64, h: 64, blank: false, hash: "h" + path};
    };
    await indexPack(f, "p", {probe});
    const m = await json(f, "index/p/m15.json");
    assert.deepStrictEqual(m.pois.map((q) => q.k), ["waypoint", undefined, "chest", undefined]);
    assert.deepStrictEqual(m.trails.map((t) => [t.m, t.t]), [["foot", true], [undefined, undefined], [undefined, true]]);
    assert.strictEqual((await json(f, "index/p/meta.json")).format, 2);
    // an image shared by two markers is probed once
    calls.length = 0;
    await indexPack(f, "p", {probe});
    assert.strictEqual(new Set(calls).size, calls.length);
    f.files.set("packs/p.taco/b.xml", new TextEncoder().encode(catXml(poiIn("a", "Data/wp.png", 9))));
    calls.length = 0;
    await indexPack(f, "p", {probe});
    assert.strictEqual(calls.filter((c) => c.endsWith("Data/wp.png")).length, 1);
    // no probe, or a failing one: nothing is blank, and a name still decides
    await indexPack(f, "p", {probe: async () => { throw new Error("x"); }});
    assert.strictEqual((await json(f, "index/p/m15.json")).pois[0].k, "waypoint");
    await indexPack(f, "p");
    assert.strictEqual((await json(f, "index/p/m15.json")).pois[1].k, undefined);
  } finally {
    for (const k of Object.keys(kindsMod.OVERRIDES)) delete kindsMod.OVERRIDES[k];
    Object.assign(kindsMod.OVERRIDES, saved);
  }
});

test("invisible_trail_texture_is_never_themed_even_without_a_probe", async () => {
  const f = fakeFiles({
    "packs/p.taco/Invisible_path.png": "x",
    "packs/p.taco/t.trl": new Uint8Array(trl(15)),
    "packs/p.taco/a.xml": catXml("<Trail type=\"a\" trailData=\"t.trl\" texture=\"Invisible_path.png\"/>"),
  });
  for (const probe of [async () => null, undefined]) {
    await indexPack(f, "p", {probe});
    const m = await json(f, "index/p/m15.json");
    assert.strictEqual(m.trails.length, 1);
    assert.strictEqual(m.trails[0].t, undefined);
  }
});
