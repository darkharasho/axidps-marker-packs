// Contact sheets: dev/art/out/sheet-<theme>.png shows every icon of a theme at the in-game
// sizes (60, 32 and 22 px), labelled with its kind, on a light and a dark game-like scene, then
// the theme's trail as a 600 px strip at 48 and 24 px tall (trail.png, and trail-tint.png tinted
// with a sample pack colour) with the four badges on it at 32 px, and the badges at 60/32/22 px.
// dev/art/out/sheet-all.png puts the three sheets side by side.
// Downscaling uses a triangle filter, close to what mipmapped textures look like in game.
// Also writes dev/art/out/large-<theme>.png (every icon at 128 on both scenes) for detail checks.
// Usage: node dev/art/sheet.js [theme...]   (run render.js first)
"use strict";
const fs = require("fs");
const path = require("path");
const {execFileSync} = require("child_process");
const crypto = require("crypto");
const {KINDS, MODES} = require("./symbols.js");
const {THEMES} = require("./frames.js");

const root = path.join(__dirname, "..", "..");
const out = path.join(__dirname, "out");
const FONT = ["/usr/share/fonts/google-noto/NotoSans-Medium.ttf"].find((f) => fs.existsSync(f));
const font = FONT ? ["-font", FONT] : [];

const W = 900, H = 420, COLS = 7, CELL_W = 128, CELL_H = 140, HEAD = 44;
// Calm game-like scenes: a vertical gradient (sky to ground) with a soft, low-contrast grey
// texture laid over it. (Plain plasma: backgrounds render as rainbow noise and mislead.)
const SCENES = [
  {name: "light", top: "#c9d6d8", bottom: "#d6bf8e", texture: 0.10, label: "#3a3222"},
  {name: "dark", top: "#18261c", bottom: "#0a110c", texture: 0.06, label: "#d8d2c0"},
];

// Cached per parameter set: the file name carries a hash of the scene and size, so editing a
// scene rebuilds it.
function scene(s, w = W, h = H) {
  const key = crypto.createHash("sha1").update(JSON.stringify([s.top, s.bottom, s.texture, w, h])).digest("hex").slice(0, 10);
  const f = path.join(out, `scene-${s.name}-${key}.png`);
  if (!fs.existsSync(f)) {
    const lo = (50 - s.texture * 50).toFixed(1), hi = (50 + s.texture * 50).toFixed(1);
    execFileSync("magick", ["-size", `${w}x${h}`, `gradient:${s.top}-${s.bottom}`,
      "(", "-seed", "7", "-size", `${w}x${h}`, "plasma:grey50-grey50", "-colorspace", "Gray",
      "-blur", "0x10", "-auto-level", "+level", `${lo}%,${hi}%`, ")",
      "-compose", "Overlay", "-composite", f]);
  }
  return f;
}

function panel(theme, s) {
  const dir = path.join(root, "themes", theme);
  const args = [scene(s)];
  const x0 = Math.floor((W - COLS * CELL_W) / 2);
  KINDS.forEach((kind, i) => {
    const x = x0 + (i % COLS) * CELL_W, y = Math.floor(i / COLS) * CELL_H;
    const png = path.join(dir, kind + ".png");
    let cx = x + 4;
    for (const size of [60, 32, 22]) {
      args.push("(", png, "-filter", "Triangle", "-resize", `${size}x${size}`, ")",
        "-geometry", `+${cx}+${y + 96 - size}`, "-composite");
      cx += size + 5;
    }
    args.push(...font, "-pointsize", "12", "-fill", s.label, "-annotate", `+${x + 6}+${y + 118}`, kind);
  });
  const f = path.join(out, `panel-${theme}-${s.name}.png`);
  execFileSync("magick", [...args, f]);
  return f;
}

// Trail panel: one per scene, below the icons.
const TRAIL_H = 250, STRIP_W = 600, STRIP_X = 16, TINT = "#3fa7d6";
const MODE_LABEL = {foot: "foot", mount: "mount", glide: "glide", jp: "jumping puzzle"};

// A trail strip: the 128 tile repeated along x at full size, then scaled down as a whole (so the
// seam is judged as the host draws it, not as a resize artefact of a small tile), optionally
// multiplied by a pack colour (R, G and B only; alpha untouched, as in the host). Each strip is
// its own file: done inside the long panel command, the channel multiply left random specks.
function strip(png, h, tint) {
  const full = Math.round(STRIP_W * 128 / h);
  const mul = tint ? [1, 3, 5].flatMap((i, c) => ["-channel", "RGB"[c], "-evaluate", "multiply",
    (parseInt(tint.slice(i, i + 2), 16) / 255).toFixed(4)]).concat(["+channel"]) : [];
  const f = path.join(out, `strip-${path.basename(path.dirname(png))}-${path.basename(png, ".png")}-${h}.png`);
  execFileSync("magick", ["-size", `${full}x128`, "-background", "none", `tile:${png}`, ...mul,
    "-filter", "Triangle", "-resize", `${STRIP_W}x${h}!`, f]);
  return [f];
}

function trailPanel(theme, s) {
  const dir = path.join(root, "themes", theme);
  const args = [scene(s, W, TRAIL_H)];
  const rows = [["trail.png", "trail.png", null], ["trail-tint.png", `trail-tint.png x ${TINT}`, TINT]];
  rows.forEach(([file, label, tint], r) => {
    const y = 14 + r * 118;
    args.push(...font, "-pointsize", "12", "-fill", s.label, "-annotate", `+${STRIP_X}+${y + 10}`, label + " at 48 and 24 px");
    args.push(...strip(path.join(dir, file), 48, tint), "-geometry", `+${STRIP_X}+${y + 18}`, "-composite");
    args.push(...strip(path.join(dir, file), 24, tint), "-geometry", `+${STRIP_X}+${y + 76}`, "-composite");
    // The four badges on the wide strip, at 32 px, as the plugin places them along a trail: in the
    // gaps between chevrons (each 48 px tile has its chevron at its centre).
    MODES.forEach((m, i) => {
      args.push("(", path.join(dir, `badge-${m}.png`), "-filter", "Triangle", "-resize", "32x32", ")",
        "-geometry", `+${STRIP_X + 96 + i * 144 - 16}+${y + 18 + 24 - 16}`, "-composite");
    });
  });
  // The badges on their own at 60, 32 and 22 px, two to a row.
  const bx = STRIP_X + STRIP_W + 26;
  MODES.forEach((m, i) => {
    const x = bx + (i % 2) * 130, y = 14 + Math.floor(i / 2) * 118;
    let cx = x;
    for (const size of [60, 32, 22]) {
      args.push("(", path.join(dir, `badge-${m}.png`), "-filter", "Triangle", "-resize", `${size}x${size}`, ")",
        "-geometry", `+${cx}+${y + 78 - size}`, "-composite");
      cx += size + 5;
    }
    args.push(...font, "-pointsize", "12", "-fill", s.label, "-annotate", `+${x + 2}+${y + 98}`, MODE_LABEL[m]);
  });
  const f = path.join(out, `trails-${theme}-${s.name}.png`);
  execFileSync("magick", [...args, f]);
  return f;
}

function large(theme) {
  const dir = path.join(root, "themes", theme);
  const rows = SCENES.map((s) => {
    const f = path.join(out, `large-${theme}-${s.name}.png`);
    execFileSync("magick", [scene(s, COLS * 136, 3 * 136),
      ...KINDS.flatMap((k, i) => [path.join(dir, k + ".png"), "-geometry",
        `+${(i % COLS) * 136 + 4}+${Math.floor(i / COLS) * 136 + 4}`, "-composite"]), f]);
    return f;
  });
  execFileSync("magick", [...rows, "-append", path.join(out, `large-${theme}.png`)]);
}

function sheet(theme) {
  fs.mkdirSync(out, {recursive: true});
  const panels = SCENES.flatMap((s) => [panel(theme, s), trailPanel(theme, s)]);
  const title = theme[0].toUpperCase() + theme.slice(1);
  const f = path.join(out, `sheet-${theme}.png`);
  execFileSync("magick", ["(", "-size", `${W}x${HEAD}`, "xc:#161616", ...font, "-pointsize", "18",
    "-fill", "#e8dcb8", "-annotate", "+14+29", `${title}: ${KINDS.length} kinds at 60 / 32 / 22 px, trail and badges, light and dark scenes`, ")",
    ...panels, "-append", "+repage", f]);
  large(theme);
  console.log(path.relative(root, f));
  return f;
}

const wanted = process.argv.slice(2);
for (const t of wanted) if (!THEMES.includes(t)) throw new Error("unknown theme: " + t);
const sheets = (wanted.length ? wanted : THEMES).map(sheet);
if (!wanted.length) {
  const f = path.join(out, "sheet-all.png");
  execFileSync("magick", [...sheets.flatMap((x) => ["(", x, "-bordercolor", "#161616", "-border", "6x0", ")"]), "+append", "+repage", f]);
  console.log(path.relative(root, f));
}
