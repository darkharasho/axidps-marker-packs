// Writes the dev previews: each window with a stubbed axidps SDK and sample data, inside a mock of
// the axidps window around it (title bar, status, background), with a theme switch. For a look in
// a browser or a headless screenshot; the pages are ignored by git. Serve the repository folder
// (python3 -m http.server) and open dev/preview-browser.html, dev/preview-categories.html,
// dev/preview-bubble.html or dev/preview-thumb.html. ?theme=<id> picks the theme, &clear=1 the
// see-through background, &scale=1.3 the text size, &compact=1 compact mode.
// Usage: node dev/preview.js
"use strict";
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");

// The axidps themes, as the overlay defines them (apps/axidps-overlay/page/ui.js, THEMES): the
// colour tokens in TOKENS order, the shape and type, and the opacity each starts with.
const TOKENS = ["bg", "bar", "raise", "raise-hi", "btn", "btn-hi", "line", "line-hi", "text", "title",
  "dim", "faint", "accent", "accent-hi", "accent-line", "accent-soft", "good", "bad", "tip"];
const SYS = 'system-ui, "DejaVu Sans", sans-serif';
const THEMES = [
  {id: "midnight", t: ["#12151b", "#12151b", "#1a1e26", "#222833", "#232a35", "#2e3746",
    "#242a34", "#343c49", "#e8eaee", "#f2f4f7", "#8d96a5", "#646d7a", "#7aa2f7", "#a9c1ff", "#34456a",
    "rgba(122,162,247,.13)", "#9ece6a", "#f7768e", "#0b0d11"],
  s: {font: '"IBM Plex Sans", ' + SYS, fs: 12, r: 10, rs: 6, bw: 1, rh: 21, bh: 32, bar: "flat"}, op: 0.94},
  {id: "glass", t: ["#0e1422", "#0e1422", "#1a2336", "#24304a", "#223050", "#2d3f66",
    "#2a3550", "#3d4c6e", "#f1f5fb", "#dfe7f5", "#9aa8c0", "#71809a", "#8ab4ff", "#bcd3ff", "#33507f",
    "rgba(138,180,255,.16)", "#7ee0a1", "#ff8fa3", "#0a0f1a"],
  s: {font: '"IBM Plex Sans", ' + SYS, fs: 12, r: 14, rs: 8, bw: 1, rh: 21, bh: 30, bar: "flat"}, op: 0.62},
  {id: "terminal", t: ["#040805", "#07100a", "#0a160d", "#0f2114", "#0c1a10", "#143020",
    "#173a22", "#24593a", "#b8f5c0", "#7dffa0", "#5f9a6a", "#3f6b49", "#39ff88", "#a4ffc6", "#1d5c34",
    "rgba(57,255,136,.12)", "#39ff88", "#ff5f56", "#020403"],
  s: {font: '"Fira Code", monospace', fs: 11.5, r: 0, rs: 0, bw: 1, rh: 18, bh: 26, bar: "line", caps: true}, op: 0.9},
  {id: "ember", t: ["#1a1512", "#241c17", "#211a15", "#2b221b", "#2e241d", "#3d3026",
    "#3a2e24", "#4d3d30", "#f0e6d8", "#e8c77f", "#a89580", "#7d6c5a", "#e8b04a", "#f6cd7d", "#5c4523",
    "rgba(232,176,74,.14)", "#a7c957", "#e86a5a", "#110d0b"],
  s: {font: "Lato, " + SYS, fs: 12.5, r: 3, rs: 2, bw: 1, rh: 20, bh: 30, bar: "fill", caps: true}, op: 1},
  {id: "verdant", t: ["#121a17", "#18231f", "#1b2924", "#22332c", "#1f2c27", "#2a3b34",
    "#25342e", "#33463e", "#e2ece7", "#c9d8d1", "#8aa198", "#66796f", "#4fd1a5", "#8ee5c6", "#2a5446",
    "rgba(79,209,165,.14)", "#a3d977", "#f08a7e", "#0b110f"],
  s: {font: '"IBM Plex Sans", ' + SYS, fs: 12, r: 10, rs: 6, bw: 1, rh: 21, bh: 30, bar: "flat"}, op: 0.85},
  {id: "frost", t: ["#f5f7fa", "#e8ecf2", "#e9edf3", "#dfe5ee", "#e2e7ee", "#d4dbe5",
    "#cdd5df", "#b5c0ce", "#1d2430", "#2e3747", "#5c6878", "#808b9a", "#2f6fdb", "#1d55b5", "#a9c2ee",
    "rgba(47,111,219,.12)", "#2f8a3e", "#c8324a", "#ffffff"],
  s: {font: "Lato, " + SYS, fs: 12.5, r: 10, rs: 6, bw: 1, rh: 20, bh: 30, bar: "flat"}, op: 0.8},
  {id: "contrast", t: ["#000000", "#0d0d0d", "#0a0a0a", "#1a1a1a", "#141414", "#2a2a2a",
    "#5a5a5a", "#8a8a8a", "#ffffff", "#ffffff", "#d0d0d0", "#b0b0b0", "#ffd400", "#ffe866", "#8a7300",
    "rgba(255,212,0,.18)", "#3dff7a", "#ff4d6a", "#000000"],
  s: {font: SYS, fs: 13, r: 0, rs: 0, bw: 2, rh: 21, bh: 30, bar: "fill"}, op: 1},
];

// The look as the SDK puts it on a page: the variables (opacity applied to the surfaces, sizes
// scaled with the text), the body classes, and its base styles. `look(params)` runs in the page.
const LOOK = `
const __THEMES = ${JSON.stringify(THEMES)};
const __TOKENS = ${JSON.stringify(TOKENS)};
function __params() {
  const u = new URLSearchParams(location.search);
  const t = __THEMES.find((x) => x.id === u.get("theme")) || __THEMES[0];
  return {theme: t, clear: u.get("clear") === "1", compact: u.get("compact") === "1",
    scale: Math.max(0.8, Math.min(1.5, Number(u.get("scale")) || 1))};
}
function __alpha(hex, a) {
  if (a >= 1 || hex[0] !== "#") return hex;
  const n = parseInt(hex.slice(1), 16);
  return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
}
function __look(doc) {
  const p = __params(), t = p.theme, st = t.s, s = p.scale, r = doc.documentElement.style;
  __TOKENS.forEach((k, i) => r.setProperty("--" + k, ["bg", "bar", "raise", "raise-hi"].includes(k) ? __alpha(t.t[i], t.op) : t.t[i]));
  r.setProperty("--font", st.font);
  r.setProperty("--fs", Math.round(st.fs * s * 100) / 100 + "px");
  for (const k of ["r", "rs", "bw"]) r.setProperty("--" + k, st[k] + "px");
  const line = Math.ceil(st.fs * s * 1.3);
  r.setProperty("--rh", (p.compact ? line : Math.round(st.rh + st.fs * (s - 1) * 1.3)) + "px");
  r.setProperty("--bh", (p.compact ? Math.max(line + 6, Math.round(22 * s)) : Math.round(st.bh + st.fs * (s - 1) * 1.3)) + "px");
  r.setProperty("--text-scale", String(s));
  return p;
}
`;

const BASE_CSS = `* { user-select: none; cursor: default; box-sizing: border-box; }
html, body { margin: 0; background: transparent; overflow: hidden; color: var(--text); font: var(--fs)/1.3 var(--font); }
body { display: inline-block; width: max-content; vertical-align: top; }
body.axidps-clear { --text: #eef1f5; --title: #ffffff; --dim: #d3d8e0; --faint: #b9c0cb; color: var(--text);
  text-shadow: 0 0 2px #000, 0 1px 2px #000, 0 0 4px rgba(0,0,0,.6); }
b, strong { font-weight: 600; }
.axidps-tip { position: fixed; display: none; padding: 3px 8px; background: var(--tip); color: var(--text);
  border: 1px solid var(--line-hi); border-radius: var(--rs); white-space: nowrap; pointer-events: none;
  font-size: calc(11px * var(--text-scale)); z-index: 2147483647; }`;

// ---- sample data ----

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
    tw: {name: "Tekkit's All-In-One", version: "3.0", source: "repo"},
    le: {name: "Lady Elyssa's Guides", version: "2026.9.21", source: "repo"},
    "import-1": {name: "Guild Hall Routes", version: null, source: "import"},
  }},
  "index/tw/cats.json": cats,
  "index/tw/meta.json": {maps: {50: {parts: 1}}},
  "index/tw/m50.json": {pois, trails: [{c: "core.vistas", f: "x"}, {c: "core.vistas", f: "x"}]},
  "index/le/cats.json": [cat("a", "Chest Runs", null, {children: ["a.b"]}), cat("a.b", "Daily Chests", "a")],
  "index/le/meta.json": {maps: {50: {parts: 1}}},
  "index/le/m50.json": {pois: [{c: "a.b"}, {c: "a.b"}, {c: "a.b"}], trails: []},
  "index/import-1/cats.json": [cat("g", "Guild Hall Routes", null)],
  "themes.json": {icons: "gilded", trails: "beacon"},
  "status.json": {rev: 1, map: 50, shown: 470, doneToday: 31, indexing: null,
    packs: {tw: {maps: {50: {icons: 190, trails: 2}}, built: 1}, le: {maps: {50: {icons: 3}}, built: 1},
      "import-1": {maps: {}, built: 1}}},
};

const entry = (Name, AuthorName, FileName, host, Size, n, TotalDownloads, LastUpdate, Categories, Description, Version) => ({
  Name, AuthorName, FileName, Download: "https://" + host + "/" + FileName, Size, MapIds: new Array(n).fill(1),
  TotalDownloads, DistinctDownloads: null, LastUpdate, Categories, Description, Version: Version || null,
});
const repoList = [
  entry("Lady Elyssa's Guides", "Lady Elyssa", "le.taco", "github.com", 44, 254, 1549, "2026-09-21T20:19:19",
    "Festivals, Jumping Puzzles, Gathering, Map Completion", "Chest runs, festivals, gathering and guild missions.", "2026.9.21"),
  entry("Lady Elyssa's Achievements & Collections", "Lady Elyssa", "lea.taco", "github.com", 20, 259, 823,
    "2026-10-02T11:32:22", "Achievements", "Achievements and collections for the Living World and every expansion."),
  entry("Tekkit's All-In-One", "Tekkit's Workshop", "tw.taco", "www.tekkitsworkshop.net", 47, 271, 589,
    "2026-09-29T14:30:16Z", "Festivals, Jumping Puzzles, Achievements, Gathering, Map Completion",
    "Jack-of-all-trades with markers and trails for most content.", "3.1"),
  entry("Teh's Trails - Map Completion", "xTeh", "teh.taco", "github.com", 4, 56, 357, "2025-12-19T23:18:43",
    "Map Completion, Lanterns", "A pack tailored for speedrunning map completion."),
  entry("[fast] TacO Markers", "[fast]", "fast.taco", "fast.farming-community.eu", 0.6, 8, 195, "2024-08-27T13:15:17Z",
    "Solo Farming, Farming, Gathering", "Markers and trails for the most profitable solo farming routes.", "2.4"),
  entry("Hero's Marker Pack", "Hero", "hero.zip", "www.heinze.fr", 3, 41, 116, "2026-10-28T15:19:45",
    "Fractals, Raids, Strike Missions, Dungeons, Builds, Gathering", "Skip guides, mechanics and encounter strategy.", "v1.9"),
  entry("Raid Guide", "Raider", "raid.taco", "packs.example.org", 3, 1, 0, "2026-08-14T00:00:00",
    "Raids", "Every raid wing, step by step.", "0.9"),
  entry("Moar Loot", "Moar", "moar.taco", "moar-loot.web.app", 0.6, 4, 0, "2026-11-01T00:00:00",
    "Farming, Gathering", "Loot routes.", "5.0"),
  entry("Beetle Racing Lines", "Rollo", "beetle.taco", "github.com", 1.2, 6, 41, "2026-11-14T00:00:00",
    "Beetle Racing", "Racing lines for every Roller Beetle course.", "1.2"),
];

// ---- the stub: the SDK the window pages get ----

const stub = `<script>
${LOOK}
window.__data = ${JSON.stringify(data)};
(function () {
  const p = __look(document);
  const base = document.createElement("style");
  base.textContent = ${JSON.stringify(BASE_CSS)};
  document.head.appendChild(base);
  addEventListener("DOMContentLoaded", () => {
    document.body.classList.toggle("caps", !!p.theme.s.caps);
    document.body.classList.toggle("compact", p.compact);
    document.body.classList.toggle("axidps-clear", p.clear);
    const tip = document.createElement("div");
    tip.className = "axidps-tip";
    document.body.appendChild(tip);
    addEventListener("mouseover", (e) => {
      const el = e.target.closest && e.target.closest("[data-tip]");
      if (!el) { tip.style.display = "none"; return; }
      tip.textContent = el.dataset.tip;
      tip.style.display = "block";
      const r = el.getBoundingClientRect();
      tip.style.left = Math.max(2, r.left) + "px";
      tip.style.top = (r.bottom + 2) + "px";
    });
  });
  let settings = {};
  const up = (m) => { if (parent !== window) parent.postMessage(m, "*"); };
  window.axidps = {
    files: {
      async read(p) { if (!(p in __data)) throw new Error("not found"); return JSON.stringify(__data[p]); },
      async write(p, v) { __data[p] = JSON.parse(v); return true; },
      async list() { return []; }, async remove() { return true; },
      // Install shows a download stuck at 40%; a pack on example.org fails.
      download(url, to, o) {
        if (/example\\.org/.test(url)) return Promise.reject(new Error("HTTP 404"));
        if (o && o.onProgress) setTimeout(() => o.onProgress(4e6, 1e7), 50);
        return new Promise(() => {});
      },
      async import() { return true; },
    },
    settings: {get() { return Object.assign({}, settings); }, set(o) { settings = Object.assign({}, o); }},
    window: {
      toggle() {}, close() {}, show() {}, hide() {},
      setStatus(text) { up({status: String(text || "")}); },
      setTitle(text) { up({title: String(text || "")}); },
    },
    on(type, fn) { if (type === "settings") setTimeout(() => fn(Object.assign({}, settings)), 0); },
  };
})();
const __repo = ${JSON.stringify(repoList)};
window.fetch = async (url) => /guildwars2/.test(String(url))
  ? {ok: true, status: 200, json: async () => ({name: "Lion's Arch"})}
  : {ok: true, status: 200, json: async () => __repo};
</script>`;

// ---- the mock axidps window around a page ----

const HOST_CSS = `${BASE_CSS}
html, body { overflow: auto; }
body { display: block; width: auto; min-height: 100vh; padding: 0; color: var(--text);
  background: radial-gradient(ellipse at 30% 20%, #6b7f8c 0%, #3c4d45 38%, #1f2a24 70%, #121813 100%); }
.switch { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; padding: 8px 12px;
  background: rgba(0,0,0,.55); font: 12px/1.3 system-ui, sans-serif; color: #ddd; }
.switch[hidden] { display: none; }
.switch a { color: #ddd; text-decoration: none; padding: 2px 8px; border: 1px solid #555; border-radius: 4px; }
.switch a.on { border-color: #fff; color: #fff; background: rgba(255,255,255,.12); }
.switch .sp { width: 12px; }
.stage { padding: 24px; display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap; }
.win { display: inline-block; background: var(--bg); border: var(--bw) solid var(--line); border-radius: var(--r);
  overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,.35); }
.win.clear { background: none; border-color: transparent; box-shadow: none; }
.win.bare { background: none; border: 0; border-radius: 0; box-shadow: none; overflow: visible; }
.bar { height: var(--bh); display: flex; align-items: center; padding: 0 6px 0 12px; gap: 8px;
  background: var(--bar); border-bottom: 1px solid var(--line); }
.bar b { color: var(--title); white-space: nowrap; letter-spacing: .01em; }
.bar .state { flex: 1; white-space: nowrap; overflow: hidden; color: var(--faint); font-size: calc(11px * var(--text-scale)); }
body.bar-flat .bar { background: transparent; }
body.bar-line .bar { background: transparent; border-bottom: 2px solid var(--accent-line); }
body.bar-line .bar b { color: var(--accent); }
body.caps .bar b { text-transform: uppercase; letter-spacing: .1em; font-size: .88em; }
iframe { display: block; border: 0; background: transparent; }`;

// A page that shows one or more windows, each an iframe sized to its page's body.
function hostPage(wins, opts) {
  const o = opts || {};
  const frames = wins.map((w) => `<div class="win${w.popup ? " bare" : ""}" data-w="${w.name}">` +
    (w.popup ? "" : `<div class="bar"><b>${w.title}</b><span class="state"></span></div>`) +
    `<iframe data-src="preview-frame-${w.name}.html" scrolling="no"></iframe></div>`).join("\n");
  return `<!doctype html><meta charset="utf-8"><title>Marker Packs preview</title>
<style>${HOST_CSS}${o.css || ""}</style>
<script>${LOOK}</script>
<div class="switch" id="switch"${o.noSwitch ? " hidden" : ""}></div>
<div class="stage">
${frames}
</div>
<script>
const p = __look(document);
document.body.classList.toggle("bar-flat", p.theme.s.bar === "flat");
document.body.classList.toggle("bar-line", p.theme.s.bar === "line");
document.body.classList.toggle("caps", !!p.theme.s.caps);
const u = new URLSearchParams(location.search);
const link = (k, v, label) => {
  const n = new URLSearchParams(u);
  if (v === null) n.delete(k); else n.set(k, v);
  const on = (u.get(k) || null) === v || (k === "theme" && !u.get("theme") && v === "midnight");
  return '<a href="?' + n + '" class="' + (on ? "on" : "") + '">' + label + '</a>';
};
document.getElementById("switch").innerHTML = __THEMES.map((t) => link("theme", t.id, t.id)).join("") +
  '<span class="sp"></span>' + link("clear", u.get("clear") === "1" ? null : "1", "see-through") +
  link("compact", u.get("compact") === "1" ? null : "1", "compact") +
  link("scale", u.get("scale") === "1.3" ? null : "1.3", "larger text");
for (const w of document.querySelectorAll(".win")) {
  if (p.clear) w.classList.add("clear");
  const f = w.querySelector("iframe");
  f.src = f.dataset.src + location.search;
  // The window follows the page's body, as axidps.window.autoSize does.
  const fit = () => {
    try {
      const b = f.contentDocument && f.contentDocument.body;
      if (!b) return;
      const r = b.getBoundingClientRect();
      f.style.width = Math.ceil(r.width) + "px";
      f.style.height = Math.ceil(r.height) + "px";
    } catch (e) { /* not loaded */ }
  };
  f.addEventListener("load", () => { fit(); setInterval(fit, 200); });
}
addEventListener("message", (e) => {
  for (const w of document.querySelectorAll(".win")) {
    const f = w.querySelector("iframe");
    if (f.contentWindow !== e.source) continue;
    if (e.data && typeof e.data.status === "string") w.querySelector(".state").textContent = e.data.status;
  }
});
</script>`;
}

const pages = {
  categories: {title: "Markers"},
  browser: {title: "Marker Packs"},
  bubble: {title: "Marker info", popup: true, after: `<script>addEventListener("load",()=>{
  document.getElementById("title").textContent="Vista: Lion's Arch harbour";
  document.getElementById("text").textContent="Climb the crane, then jump to the ledge on the left.";
  document.getElementById("hint").textContent="Press F to hide";});</script>`},
};

for (const [name, o] of Object.entries(pages)) {
  let html = fs.readFileSync(path.join(root, name + ".html"), "utf8");
  html = html.replace('<script src="/_sdk/axidps.js"></script>', '<base href="../">\n' + stub);
  if (o.after) html += o.after;
  fs.writeFileSync(path.join(__dirname, "preview-frame-" + name + ".html"), html);
  fs.writeFileSync(path.join(__dirname, "preview-" + name + ".html"), hostPage([{name, title: o.title, popup: o.popup}]));
}

// The store thumbnail: the three windows over a game-like backdrop, 960 x 540.
fs.writeFileSync(path.join(__dirname, "preview-thumb.html"), hostPage([
  {name: "categories", title: "Markers"}, {name: "browser", title: "Marker Packs"},
  {name: "bubble", title: "Marker info", popup: true},
], {noSwitch: true, css: `html,body{width:960px;height:540px;overflow:hidden;min-height:0}
.stage{position:relative;padding:0;display:block}
.win[data-w="categories"]{position:absolute;left:30px;top:24px}
.win[data-w="browser"]{position:absolute;left:490px;top:16px}
.win[data-w="bubble"]{position:absolute;left:60px;top:420px}`}));
console.log("wrote dev/preview-{categories,browser,bubble,thumb}.html and dev/preview-frame-*.html");
