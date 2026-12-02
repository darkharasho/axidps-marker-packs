// Contact sheets: dev/art/out/sheet-<theme>.png shows every icon of a theme at the in-game
// sizes (60, 32 and 22 px), labelled with its kind, on a light and a dark game-like scene.
// Downscaling uses a triangle filter, close to what mipmapped textures look like in game.
// Also writes dev/art/out/large-<theme>.png (every icon at 128 on both scenes) for detail checks.
// Usage: node dev/art/sheet.js [theme...]   (run render.js first)
"use strict";
const fs = require("fs");
const path = require("path");
const {execFileSync} = require("child_process");
const {KINDS} = require("./symbols.js");
const {THEMES} = require("./frames.js");

const root = path.join(__dirname, "..", "..");
const out = path.join(__dirname, "out");
const FONT = ["/usr/share/fonts/google-noto/NotoSans-Medium.ttf"].find((f) => fs.existsSync(f));
const font = FONT ? ["-font", FONT] : [];

const W = 900, H = 420, COLS = 7, CELL_W = 128, CELL_H = 140, HEAD = 44;
const SCENES = [
  {name: "light", plasma: "plasma:wheat-khaki", label: "#3a3222"},
  {name: "dark", plasma: "plasma:#1c2a1e-#0b100c", label: "#d8d2c0"},
];

function scene(s) {
  const f = path.join(out, `scene-${s.name}.png`);
  if (!fs.existsSync(f)) {
    // Fixed seed so every sheet uses the same background.
    execFileSync("magick", ["-seed", "7", "-size", `${W}x${H}`, s.plasma, "-blur", "0x6", f]);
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
    execFileSync("magick", ["-size", `${COLS * 136}x${3 * 136}`, s.plasma, "-blur", "0x6",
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
