// Renders theme icons: writes dev/art/out/<theme>/<kind>.svg, then rasterises each with
// rsvg-convert to themes/<theme>/<kind>.png (128x128).
// Usage: node dev/art/render.js [theme...]   (default: every theme in frames.js)
"use strict";
const fs = require("fs");
const path = require("path");
const {execFileSync} = require("child_process");
const {KINDS, KIND_SYMBOL} = require("./symbols.js");
const {KIND_COLOUR} = require("./palette.js");
const {THEMES, frame} = require("./frames.js");

const root = path.join(__dirname, "..", "..");

function render(theme) {
  const svgDir = path.join(__dirname, "out", theme);
  const pngDir = path.join(root, "themes", theme);
  fs.mkdirSync(svgDir, {recursive: true});
  fs.mkdirSync(pngDir, {recursive: true});
  for (const kind of KINDS) {
    const svg = path.join(svgDir, kind + ".svg");
    fs.writeFileSync(svg, frame(theme, kind, KIND_COLOUR[kind], KIND_SYMBOL[kind]));
    execFileSync("rsvg-convert", ["-w", "128", "-h", "128", "-o", path.join(pngDir, kind + ".png"), svg]);
  }
  console.log(`${theme}: ${KINDS.length} icons -> ${path.relative(root, pngDir)}/`);
}

const wanted = process.argv.slice(2);
for (const t of wanted) if (!THEMES.includes(t)) throw new Error("unknown theme: " + t);
for (const t of wanted.length ? wanted : THEMES) render(t);
