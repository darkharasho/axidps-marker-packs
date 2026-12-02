// Kind colours shared by every theme (Beacon pin fill, Glyph stroke, Gilded inner ring), plus
// small colour helpers for frames. Colours are mid-tones chosen so a white symbol on them and
// the colour itself on a dark scene both read.
"use strict";

const KIND_COLOUR = {
  waypoint: "#2f7fd6",
  vista: "#8a5bd8",
  heropoint: "#10a39a",
  poi: "#e07b1f",
  heart: "#d8457a",
  jump: "#1fa8d4",
  chest: "#b9803a",
  gathering: "#5aa83a",
  fishing: "#2a84a8",
  dig: "#8f6a4c",
  mount: "#c8562c",
  glide: "#6a9fe6",
  checkpoint: "#d99b14",
  start: "#22a06b",
  finish: "#566170",
  fight: "#d23a35",
  collectible: "#b94fc0",
  interact: "#7e7f92",
  info: "#5866d6",
  vendor: "#8c9a2f",
  direction: "#3a70a8",
};

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hex(c) {
  return "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

// mix(a, b, t): t=0 gives a, t=1 gives b.
function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return hex(x.map((v, i) => v + (y[i] - v) * t));
}

const lighten = (c, t) => mix(c, "#ffffff", t);
const darken = (c, t) => mix(c, "#000000", t);

// WCAG relative luminance and contrast ratio.
function luminance(c) {
  return rgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }).reduce((sum, s, i) => sum + s * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// Raise HSL lightness (hue and saturation kept, so reds stay red rather than turning pink as a
// mix with white would) until the colour reaches `ratio` against `bg`.
function liftTo(c, bg, ratio) {
  const [r, g, b] = rgb(c).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l0 = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const at = (l) => {
    const C = (1 - Math.abs(2 * l - 1)) * s, X = C * (1 - Math.abs((h % 2 + 2) % 2 - 1)), m = l - C / 2;
    const seg = [[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][Math.floor((h + 6) % 6)];
    return hex(seg.map((v) => (v + m) * 255));
  };
  for (let l = l0; l <= 1; l += 0.005) if (contrast(at(l), bg) >= ratio) return at(l);
  return "#ffffff";
}

// Glyph draws the symbol in the kind colour straight on the scene, and Gilded's inner ring sits on
// a near-black plate, so both use these: each kind colour lifted to 4.5:1 against the dark scene
// (#18261c, the lighter end of the sheet's forest night). Colours that already pass are unchanged.
// KIND_COLOUR itself stays as is (it is Beacon's approved pin fill).
const DARK_SCENE = "#18261c";
const onDark = (c) => liftTo(c, DARK_SCENE, 4.5);
const GLYPH_COLOUR = Object.fromEntries(Object.entries(KIND_COLOUR).map(([k, c]) => [k, onDark(c)]));

// Travel-mode badge colours (Beacon's disc, Glyph's ring and symbol): four clearly apart hues.
// Mount matches the mount kind; the others are new so glide and jumping puzzle are not two blues.
const MODE_COLOUR = {
  foot: "#3d9a5f",
  mount: KIND_COLOUR.mount,
  glide: "#4a8fe0",
  jp: "#9a5bd0",
};

// The colour baked into each theme's trail.png (used when a trail has no pack colour):
// Beacon's ribbon, Gilded's gold, Glyph's chevrons. trail-tint.png carries no colour.
const TRAIL_COLOUR = {
  beacon: "#f0a032",
  gilded: "#c9a45c",
  glyph: "#4cc3e6",
};

module.exports = {KIND_COLOUR, MODE_COLOUR, TRAIL_COLOUR, GLYPH_COLOUR, DARK_SCENE, onDark, mix, lighten, darken, rgb, contrast};
