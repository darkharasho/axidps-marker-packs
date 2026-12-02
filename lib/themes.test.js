const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const T = require("./themes.js");
const palette = require("../dev/art/palette.js");

function fakeFiles(init) {
  const data = new Map(Object.entries(init || {}));
  const writes = [];
  return {
    data, writes,
    async read(p) {
      if (!data.has(p)) throw new Error("not found");
      return data.get(p);
    },
    async write(p, v) {
      data.set(p, v);
      writes.push(p);
      return true;
    },
  };
}

function fetcher(failOn) {
  const f = async (p) => {
    f.calls++;
    if (f.calls === failOn) throw new Error("boom");
    return new ArrayBuffer(4);
  };
  f.calls = 0;
  return f;
}

const art = (files) => files.writes.filter((p) => p !== "themes/stamp.json");

test("normalize falls back to beacon", () => {
  assert.deepStrictEqual(T.normalize({icons: "gilded", trails: "nope"}), {icons: "gilded", trails: "beacon"});
  assert.deepStrictEqual(T.normalize(null), {icons: "beacon", trails: "beacon"});
  assert.deepStrictEqual(T.normalize({icons: "pack", trails: "glyph"}), {icons: "pack", trails: "glyph"});
  assert.deepStrictEqual(T.CHOICES, ["beacon", "gilded", "glyph", "pack"]);
});

test("ASSETS are 27 files that all ship", () => {
  assert.strictEqual(T.ASSETS.length, 27);
  for (const t of T.THEMES) for (const a of T.ASSETS) {
    assert.ok(fs.existsSync(path.join(__dirname, "..", "themes", t, a)), t + "/" + a);
  }
});

test("paths", () => {
  assert.strictEqual(T.iconPath("glyph", "vista"), "themes/glyph/vista.png");
  assert.strictEqual(T.badgePath("gilded", "jp"), "themes/gilded/badge-jp.png");
  assert.strictEqual(T.trailPath("beacon", true), "themes/beacon/trail-tint.png");
  assert.strictEqual(T.trailPath("beacon", false), "themes/beacon/trail.png");
});

test("TRAIL_COLOUR matches the palette", () => {
  assert.deepStrictEqual(T.TRAIL_COLOUR, palette.TRAIL_COLOUR);
});

test("ensureFiles copies once, then not again", async () => {
  const files = fakeFiles();
  const f = fetcher();
  assert.strictEqual(await T.ensureFiles(files, f), true);
  assert.strictEqual(f.calls, 81);
  assert.strictEqual(art(files).length, 81);
  const f2 = fetcher();
  assert.strictEqual(await T.ensureFiles(files, f2), true);
  assert.strictEqual(f2.calls, 0);
});

test("ensureFiles copies again for an older rev", async () => {
  const files = fakeFiles({"themes/stamp.json": JSON.stringify({rev: T.REV - 1, n: 81})});
  const f = fetcher();
  assert.strictEqual(await T.ensureFiles(files, f), true);
  assert.strictEqual(f.calls, 81);
});

test("ensureFiles fails without a stamp when a fetch throws", async () => {
  const files = fakeFiles();
  assert.strictEqual(await T.ensureFiles(files, fetcher(5)), false);
  assert.ok(!files.data.has("themes/stamp.json"));
});
