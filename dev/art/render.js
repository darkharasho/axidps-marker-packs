// Renders theme art: writes dev/art/out/<theme>/<name>.svg, then rasterises each with
// rsvg-convert to themes/<theme>/<name>.png (128x128): the 21 kind icons, badge-<mode> for the
// four travel modes, trail.png (in the theme's trail colour) and trail-tint.png (white and greys).
// Usage: node dev/art/render.js [theme...]   (default: every theme in frames.js)
"use strict";
const fs = require("fs");
const path = require("path");
const {execFileSync} = require("child_process");
const {KINDS, MODES, KIND_SYMBOL} = require("./symbols.js");
const {KIND_COLOUR} = require("./palette.js");
const {THEMES, frame, badge, trail} = require("./frames.js");

const root = path.join(__dirname, "..", "..");

function render(theme) {
  const svgDir = path.join(__dirname, "out", theme);
  const pngDir = path.join(root, "themes", theme);
  fs.mkdirSync(svgDir, {recursive: true});
  fs.mkdirSync(pngDir, {recursive: true});
  const docs = KINDS.map((kind) => [kind, frame(theme, kind, KIND_COLOUR[kind], KIND_SYMBOL[kind])])
    .concat(MODES.map((mode) => ["badge-" + mode, badge(theme, mode)]))
    .concat([["trail", trail(theme, false)], ["trail-tint", trail(theme, true)]]);
  for (const [name, doc] of docs) {
    const svg = path.join(svgDir, name + ".svg");
    fs.writeFileSync(svg, doc);
    execFileSync("rsvg-convert", ["-w", "128", "-h", "128", "-o", path.join(pngDir, name + ".png"), svg]);
  }
  console.log(`${theme}: ${KINDS.length} icons, ${MODES.length} badges, 2 trails -> ${path.relative(root, pngDir)}/`);
}

const wanted = process.argv.slice(2);
for (const t of wanted) if (!THEMES.includes(t)) throw new Error("unknown theme: " + t);
for (const t of wanted.length ? wanted : THEMES) render(t);
