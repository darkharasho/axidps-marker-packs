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

// WCAG relative luminance and contrast ratio.
function luminance(hex) {
  return palette.rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("glyph_colours_read_on_the_dark_scene", () => {
  // The lighter (top) end of the sheet's dark scene; the halo carries the light scene.
  for (const k of KIND_IDS) {
    const c = palette.GLYPH_COLOUR[k] || "";
    assert.match(c, /^#[0-9a-f]{6}$/, k);
    assert.ok(contrast(c, "#18261c") >= 4.5, `${k} ${c} contrast ${contrast(c, "#18261c").toFixed(2)}`);
  }
});
