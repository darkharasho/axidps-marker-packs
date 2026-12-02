const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "..");
const symbols = require("./symbols.js");
const palette = require("./palette.js");
const frames = require("./frames.js");

const KIND_IDS = ["waypoint", "vista", "heropoint", "poi", "heart", "jump", "chest", "gathering",
  "fishing", "dig", "mount", "glide", "checkpoint", "start", "finish", "fight", "collectible",
  "interact", "info", "vendor", "direction"];

test("kinds_are_the_21_ids_in_order", () => {
  assert.deepStrictEqual(symbols.KINDS, KIND_IDS);
});

test("modes_are_the_badge_ids", () => {
  assert.deepStrictEqual(symbols.MODES, ["foot", "mount", "glide", "jp"]);
});

test("every_kind_has_a_colour", () => {
  for (const k of KIND_IDS) assert.match(palette.KIND_COLOUR[k] || "", /^#[0-9a-f]{6}$/, k);
});

test("every_kind_and_mode_has_a_symbol", () => {
  for (const id of KIND_IDS) assert.ok(symbols.KIND_SYMBOL[id] && symbols.KIND_SYMBOL[id].trim(), id);
  for (const id of symbols.MODES) assert.ok(symbols.MODE_SYMBOL[id] && symbols.MODE_SYMBOL[id].trim(), id);
});

test("symbols_are_theme_neutral", () => {
  const all = Object.values(symbols.KIND_SYMBOL).concat(Object.values(symbols.MODE_SYMBOL));
  for (const s of all) assert.doesNotMatch(s, /#[0-9a-fA-F]{3,6}\b|rgb\(/, "symbols use currentColor only");
});

test("frames_build_a_128_svg_document", () => {
  for (const theme of frames.THEMES) {
    const svg = frames.frame(theme, "chest", palette.KIND_COLOUR.chest, symbols.KIND_SYMBOL.chest);
    assert.match(svg, /^<svg[^>]*width="128"[^>]*height="128"/, theme);
    assert.match(svg, /viewBox="0 0 128 128"/, theme);
  }
});

test("rendered_pngs_exist_at_128", () => {
  for (const theme of frames.THEMES) {
    for (const k of KIND_IDS) {
      const f = path.join(root, "themes", theme, k + ".png");
      assert.ok(fs.existsSync(f), f);
      const b = fs.readFileSync(f);
      assert.strictEqual(b.toString("latin1", 12, 16), "IHDR", f);
      assert.strictEqual(b.readUInt32BE(16), 128, f + " width");
      assert.strictEqual(b.readUInt32BE(20), 128, f + " height");
    }
  }
});

test("themes_are_beacon_gilded_glyph", () => {
  assert.deepStrictEqual(frames.THEMES, ["beacon", "gilded", "glyph"]);
});

test("gilded_uses_the_medallion_values", () => {
  const svg = frames.frame("gilded", "chest", palette.KIND_COLOUR.chest, symbols.KIND_SYMBOL.chest);
  for (const c of ["#2a2118", "#120e0a", "#c9a45c", "#8a6d36", "#efe6d2"]) assert.ok(svg.includes(c), c);
});

test("glyph_has_no_plate_and_a_dark_halo", () => {
  const svg = frames.frame("glyph", "chest", palette.KIND_COLOUR.chest, symbols.KIND_SYMBOL.chest);
  assert.ok(svg.includes("#0b0b0b"), "halo colour");
  assert.match(svg, /opacity="0\.7"/, "halo at 70%");
});

test("contrast_matches_known_ratios", () => {
  assert.strictEqual(palette.contrast("#ffffff", "#000000").toFixed(2), "21.00");
  assert.strictEqual(palette.contrast("#000000", "#ffffff").toFixed(2), "21.00");
  assert.strictEqual(palette.contrast("#777777", "#ffffff").toFixed(2), "4.48");
  assert.strictEqual(palette.contrast("#2f7fd6", "#2f7fd6").toFixed(2), "1.00");
});

test("glyph_colours_read_on_the_dark_scene", () => {
  // The lighter (top) end of the sheet's dark scene; the halo carries the light scene.
  for (const k of KIND_IDS) {
    const c = palette.GLYPH_COLOUR[k] || "";
    assert.match(c, /^#[0-9a-f]{6}$/, k);
    const r = palette.contrast(c, "#18261c");
    assert.ok(r >= 4.5, `${k} ${c} contrast ${r.toFixed(2)}`);
  }
  // Spot checks: unchanged when already passing, lifted when not.
  assert.strictEqual(palette.GLYPH_COLOUR.checkpoint, "#d99b14");
  assert.strictEqual(palette.GLYPH_COLOUR.direction, "#578dc5");
  assert.strictEqual(palette.GLYPH_COLOUR.finish, "#7e8b9c");
});

test("gilded_line_matches_beacon", () => {
  const line = (theme) => {
    const svg = frames.frame(theme, "chest", palette.KIND_COLOUR.chest, symbols.KIND_SYMBOL.chest);
    const g = svg.match(/scale\(([\d.]+)\)[^>]*>\s*<g [^>]*stroke-width="([\d.]+)"/);
    return Number(g[1]) * Number(g[2]);
  };
  assert.ok(Math.abs(line("gilded") - line("beacon")) < 0.01, `${line("gilded")} vs ${line("beacon")}`);
});

// ---------- Task 3: badges, trails ----------

const zlib = require("zlib");

// Minimal PNG reader for what rsvg-convert writes (8-bit RGBA, not interlaced).
function readPng(file) {
  const b = fs.readFileSync(file);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  assert.strictEqual(b[24], 8, file + " bit depth");
  assert.strictEqual(b[25], 6, file + " colour type RGBA");
  const idat = [];
  for (let p = 8; p < b.length;) {
    const len = b.readUInt32BE(p), type = b.toString("latin1", p + 4, p + 8);
    if (type === "IDAT") idat.push(b.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4, stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const up = y ? px[(y - 1) * stride + x] : 0;
      const ul = y && x >= bpp ? px[(y - 1) * stride + x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const pp = a + up - ul, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - ul);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : ul;
      }
      px[y * stride + x] = v & 255;
    }
  }
  return {w, h, at: (x, y) => [...px.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)]};
}

const THEME_FILES = KIND_IDS.concat(symbols.MODES.map((m) => "badge-" + m), ["trail", "trail-tint"]);

test("every_theme_has_27_files_at_128", () => {
  assert.strictEqual(THEME_FILES.length, 27);
  for (const theme of frames.THEMES) {
    for (const name of THEME_FILES) {
      const f = path.join(root, "themes", theme, name + ".png");
      assert.ok(fs.existsSync(f), f);
      const b = fs.readFileSync(f);
      assert.strictEqual(b.readUInt32BE(16), 128, f + " width");
      assert.strictEqual(b.readUInt32BE(20), 128, f + " height");
    }
  }
});

test("trail_colour_has_every_theme", () => {
  assert.deepStrictEqual(Object.keys(palette.TRAIL_COLOUR).sort(), [...frames.THEMES].sort());
  for (const t of frames.THEMES) assert.match(palette.TRAIL_COLOUR[t], /^#[0-9a-f]{6}$/, t);
});

test("badges_and_trails_build_128_svg_documents", () => {
  for (const theme of frames.THEMES) {
    const docs = symbols.MODES.map((m) => frames.badge(theme, m))
      .concat([frames.trail(theme, false), frames.trail(theme, true)]);
    for (const svg of docs) assert.match(svg, /^<svg[^>]*width="128"[^>]*height="128"[^>]*viewBox="0 0 128 128"/, theme);
  }
});

test("trail_tiles_repeat_seamlessly_along_x", () => {
  // The last column must flow into the first: compare column 127 with column 0 on every row.
  for (const theme of frames.THEMES) {
    for (const name of ["trail", "trail-tint"]) {
      const img = readPng(path.join(root, "themes", theme, name + ".png"));
      let worst = 0;
      for (let y = 0; y < img.h; y++) {
        const a = img.at(0, y), b = img.at(img.w - 1, y);
        for (let c = 0; c < 4; c++) worst = Math.max(worst, Math.abs(a[c] - b[c]));
      }
      assert.ok(worst <= 2, `${theme}/${name}.png seam differs by ${worst}`);
    }
  }
});

test("trail_tint_is_white_and_greys", () => {
  for (const theme of frames.THEMES) {
    const img = readPng(path.join(root, "themes", theme, "trail-tint.png"));
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      const [r, g, b, a] = img.at(x, y);
      if (a) assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 1, `${theme} (${x},${y}) ${r},${g},${b}`);
    }
  }
});
