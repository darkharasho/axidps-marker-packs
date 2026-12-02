// Writes dev/preview-<window>.html: each window with a stubbed axidps SDK and sample data, for a
// look in a browser (or a headless screenshot). The pages are ignored by git.
// Usage: node dev/preview.js
"use strict";
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const cat = (p, display, parent, o) => Object.assign({
  path: p, display, parent, defaultOn: true, separator: false, hidden: false, children: [], festival: null,
}, o || {});

const cats = [
  cat("core", "Core Tyria", null, {children: ["core.hp", "core.vistas", "core.ore", "core.mc"]}),
  cat("core.hp", "Hero Points", "core"),
  cat("core.vistas", "Vistas", "core"),
  cat("core.ore", "Rich Ore Nodes", "core", {defaultOn: false}),
  cat("core.mc", "Map Completion", "core", {children: ["core.mc.a"]}),
  cat("core.mc.a", "Hearts", "core.mc"),
  cat("fest", "Festivals", null, {festival: "halloween"}),
  cat("guides", "Guides", null, {separator: true}),
];
const pois = [];
const add = (c, n) => { for (let i = 0; i < n; i++) pois.push({c}); };
add("core.hp", 9); add("core.vistas", 14); add("core.ore", 20); add("core.mc.a", 130); add("fest", 4);

const data = {
  "installed.json": {packs: {
    t: {name: "Tekkit's All-In-One", version: "3.1", source: "repo"},
    h: {name: "Hero's Timers", version: "2.0", source: "repo"},
  }},
  "index/t/cats.json": cats,
  "index/t/meta.json": {maps: {50: {parts: 1}}},
  "index/t/m50.json": {pois, trails: [{c: "core.vistas", f: "x"}, {c: "core.vistas", f: "x"}]},
  "index/h/cats.json": [cat("a", "Timers", null)],
  "themes.json": {icons: "gilded", trails: "beacon"},
  "status.json": {rev: 1, map: 50, shown: 470, doneToday: 31, indexing: null,
    packs: {t: {maps: {50: {icons: 190, trails: 2}}, built: 1}, h: {maps: {}, built: 1}}},
};

const repoList = [
  {Name: "Tekkit's All-In-One", Description: "Everything for Core Tyria", FileName: "t.taco", Version: "3.1",
    Download: "https://www.tekkitsworkshop.net/t.taco", Size: 19.4, AuthorName: "Tekkit", LastUpdate: "2026-10-30",
    MapIds: new Array(120).fill(1)},
  {Name: "Hero's Timers", FileName: "h.taco", Version: "2.1", Download: "https://github.com/x/h/releases/download/v2/h.taco",
    Size: 1.2, AuthorName: "Hero", LastUpdate: "2026-11-20", MapIds: [1, 2, 3]},
  {Name: "Farming Community Pack", FileName: "fc.taco", Version: "1.4",
    Download: "https://fast.farming-community.eu/fc.taco", Size: 7.8, AuthorName: "FC", LastUpdate: "2026-09-02", MapIds: [1, 2]},
  {Name: "Raid Guide", FileName: "raid.taco", Version: "0.9", Download: "https://example.org/raid.taco",
    Size: 3.0, AuthorName: "Raider", LastUpdate: "2026-08-14", MapIds: [1]},
  {Name: "Moar Loot", FileName: "moar.taco", Version: "5.0", Download: "https://moar-loot.web.app/moar.taco",
    Size: 0.6, AuthorName: "Moar", LastUpdate: "2026-11-01", MapIds: [1, 2, 3, 4]},
];

const stub = `<script>
window.__data = ${JSON.stringify(data)};
window.axidps = {
  files: {
    async read(p) { if (!(p in __data)) throw new Error("not found"); return JSON.stringify(__data[p]); },
    async write(p, v) { __data[p] = JSON.parse(v); return true; },
    async list() { return []; }, async remove() { return true; },
    async download() { return true; }, async import() { return true; },
  },
  settings: {get() { return {}; }, set() {}},
  window: {toggle() {}, close() {}},
  on() {},
};
const __repo = ${JSON.stringify(repoList)};
window.fetch = async () => ({ok: true, status: 200, json: async () => __repo});
</script>`;

const pages = {
  categories: {},
  browser: {},
  bubble: {after: `<style>body{padding:24px}</style>
<script>addEventListener("load",()=>{
  document.getElementById("title").textContent="Vista: Lion's Arch harbour";
  document.getElementById("text").textContent="Climb the crane, then jump to the ledge on the left.";
  document.getElementById("hint").textContent="Press F to hide";});</script>`},
};

for (const [name, o] of Object.entries(pages)) {
  let html = fs.readFileSync(path.join(root, name + ".html"), "utf8");
  html = html.replace('<script src="/_sdk/axidps.js"></script>', '<base href="../">\n' + stub);
  html = html.replace("</style>", "</style>\n<style>html{background:#26302a}</style>\n<script>if (parent !== window) document.documentElement.style.background = \"transparent\";</script>");
  if (o.after) html += o.after;
  fs.writeFileSync(path.join(__dirname, "preview-" + name + ".html"), html);
}

// The store thumbnail: the three windows over a dark backdrop.
fs.writeFileSync(path.join(__dirname, "preview-thumb.html"), `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;width:960px;height:540px;overflow:hidden;
background:radial-gradient(ellipse at 50% 120%,#3a4a3c,#1b2420 60%,#10140f)}
iframe{position:absolute;border:0;background:transparent}</style>
<iframe src="preview-categories.html" style="left:30px;top:30px;width:380px;height:300px"></iframe>
<iframe src="preview-browser.html" style="left:480px;top:20px;width:450px;height:500px"></iframe>
<iframe src="preview-bubble.html" style="left:30px;top:330px;width:420px;height:200px"></iframe>`);
console.log("wrote dev/preview-{categories,browser,bubble,thumb}.html");
