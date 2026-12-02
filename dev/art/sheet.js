// Contact sheets: dev/art/out/sheet-<theme>.png shows every icon of a theme at the in-game
// sizes (60, 32 and 22 px), labelled with its kind, on a light and a dark game-like scene.
// Downscaling uses a triangle filter, close to what mipmapped textures look like in game.
// Also writes dev/art/out/large-<theme>.png (every icon at 128 on both scenes) for detail checks.
// Usage: node dev/art/sheet.js [theme...]   (run render.js first)
"use strict";
const fs = require("fs");
const path = require("path");
const {execFileSync} = require("child_process");
const crypto = require("crypto");
const {KINDS} = require("./symbols.js");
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
  const panels = SCENES.map((s) => panel(theme, s));
  const title = theme[0].toUpperCase() + theme.slice(1);
  const f = path.join(out, `sheet-${theme}.png`);
  execFileSync("magick", ["(", "-size", `${W}x${HEAD}`, "xc:#161616", ...font, "-pointsize", "18",
    "-fill", "#e8dcb8", "-annotate", "+14+29", `${title}: ${KINDS.length} kinds at 60 / 32 / 22 px, light and dark scenes`, ")",
    ...panels, "-append", f]);
  large(theme);
  console.log(path.relative(root, f));
}

const wanted = process.argv.slice(2);
for (const t of wanted) if (!THEMES.includes(t)) throw new Error("unknown theme: " + t);
for (const t of wanted.length ? wanted : THEMES) sheet(t);
