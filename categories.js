// Marker Packs: the categories window. The pure parts (the tree's rows, toggling, counting) are
// tested with node; the page part reads the index and status files and writes choices.json and
// themes.json.
// Loaded in a page it sets `markerCategories` and runs the window; under node it is the module's export.
(function (root) {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const filters = isNode ? require("./lib/filters.js") : root.markerFilters;
  const themes = isNode ? require("./lib/themes.js") : root.markerThemes;
  const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);

  // ---- the category model ----

  // One pack's cats.json as lookups: by path, the roots, and each category's own on-ness.
  function model(cats) {
    const by = new Map();
    for (const c of Array.isArray(cats) ? cats : []) if (c && typeof c.path === "string") by.set(c.path, c);
    const kids = (c) => (Array.isArray(c.children) ? c.children : []).filter((p) => by.has(p));
    const roots = [...by.values()].filter((c) => c.parent === null || c.parent === undefined || !by.has(c.parent));
    return {by, kids, roots: roots.map((c) => c.path)};
  }

  // A category is off when its choice is false, or it has none and is off by default.
  function ownOn(choices, pack, c) {
    const k = pack + ":" + c.path;
    return has(choices, k) && typeof choices[k] === "boolean" ? choices[k] : c.defaultOn !== false;
  }

  // On-ness as the engine sees it: the category and every ancestor on.
  function effective(choices, pack, m) {
    const memo = new Map();
    const eff = (path) => {
      if (memo.has(path)) return memo.get(path);
      memo.set(path, false); // a parent loop reads as off
      const c = m.by.get(path);
      const v = ownOn(choices, pack, c) && (c.parent == null || !m.by.has(c.parent) || eff(c.parent));
      memo.set(path, v);
      return v;
    };
    return eff;
  }

  // "on", "off" or "part" for a category (or, for path "", the whole pack). Hidden categories and
  // separators don't count toward a mix: the player can't see or tick them.
  function stateOf(m, eff, path) {
    const seen = {on: false, off: false};
    const walk = (p) => {
      const c = m.by.get(p);
      if (!c || c.hidden) return;
      if (!c.separator) seen[eff(p) ? "on" : "off"] = true;
      for (const k of m.kids(c)) walk(k);
    };
    if (path === "") {
      for (const r of m.roots) walk(r);
    } else {
      if (!eff(path)) return "off";
      walk(path);
    }
    return seen.on && seen.off ? "part" : seen.off ? "off" : "on";
  }

  const splitKey = (key) => {
    const i = key.indexOf(":");
    return [key.slice(0, i), key.slice(i + 1)];
  };

  // Flips `key` ("<pack>:<path>", or "<pack>:" for the whole pack) and everything under it: a
  // category that is all on turns off, one that is off or mixed turns on. Turning one on under an
  // off parent turns the parents on and keeps their other children off. Returns new choices.
  function toggle(choices, key, cats) {
    const out = Object.assign({}, choices);
    const [pack, path] = splitKey(key);
    const m = model(cats);
    const eff = effective(choices, pack, m);
    if (path !== "" && !m.by.has(path)) return out;
    const on = stateOf(m, eff, path) !== "on";
    const setTree = (p) => {
      out[pack + ":" + p] = on;
      for (const k of m.kids(m.by.get(p))) setTree(k);
    };
    if (path === "") {
      for (const c of m.by.values()) out[pack + ":" + c.path] = on;
      return out;
    }
    setTree(path);
    if (on) {
      const chain = [];
      for (let c = m.by.get(path); c.parent != null && m.by.has(c.parent); c = m.by.get(c.parent)) chain.unshift(c.parent);
      chain.forEach((a, i) => {
        if (eff(a)) return;
        out[pack + ":" + a] = true;
        const next = i + 1 < chain.length ? chain[i + 1] : path;
        for (const k of m.kids(m.by.get(a))) if (k !== next) out[pack + ":" + k] = false;
      });
    }
    return out;
  }

  // ---- counts ----

  // Index records of one map (its parts: {pois, trails} objects or plain arrays) counted by category.
  function countRecords(parts) {
    const out = {};
    const add = (r, trail) => {
      if (!r || typeof r.c !== "string") return;
      const e = out[r.c] || (out[r.c] = {i: 0, t: 0});
      if (trail) e.t++;
      else e.i++;
    };
    for (const part of parts || []) {
      if (Array.isArray(part)) {
        for (const r of part) add(r, r && typeof r.f === "string");
      } else if (part && typeof part === "object") {
        for (const r of Array.isArray(part.pois) ? part.pois : []) add(r, false);
        for (const r of Array.isArray(part.trails) ? part.trails : []) add(r, true);
      }
    }
    return out;
  }

  function countLabel(n) {
    if (!n || n.i + n.t === 0) return "";
    const trails = n.t + (n.t === 1 ? " trail" : " trails");
    if (n.t === 0) return String(n.i);
    if (n.i === 0) return trails;
    return n.i + " · " + trails;
  }

  function footerText(status, mapName) {
    const s = status || {};
    const where = Number.isFinite(s.map) ? (mapName || "Map " + s.map) : "No map";
    const num = (v) => (Number.isFinite(v) ? v : 0);
    return where + " · " + num(s.shown) + " shown · " + num(s.doneToday) + " done today";
  }

  function offSeason(c, now) {
    if (typeof c.festival !== "string" || c.festival === "") return false;
    const names = c.festival.split(",").map((s) => s.trim()).filter((s) => s !== "");
    return names.length > 0 && !names.some((f) => filters.inSeason(f, now));
  }

  // ---- the rows ----

  // The visible rows of every pack, in order. `packs`: [{id, name, cats, onMap}]; `choices`:
  // choices.json; `mapOnly`: hide categories with nothing on this map; `mapCounts`:
  // {[pack]: countRecords(...)} for the current map; `opts.open`: a Set of expanded keys
  // (packs "<id>:" included); `opts.now`: for festivals.
  function treeRows(packs, choices, mapOnly, mapCounts, opts) {
    const o = opts || {};
    const open = o.open instanceof Set ? o.open : new Set();
    const now = Number.isFinite(o.now) ? o.now : Date.now();
    const rows = [];
    for (const p of packs || []) {
      const m = model(p.cats);
      const eff = effective(choices || {}, p.id, m);
      const raw = (mapCounts && mapCounts[p.id]) || {};
      const sub = new Map();
      const subCount = (path) => {
        if (sub.has(path)) return sub.get(path);
        sub.set(path, {i: 0, t: 0});
        const own = raw[path] || {i: 0, t: 0};
        const n = {i: own.i || 0, t: own.t || 0};
        for (const k of m.kids(m.by.get(path))) {
          const s = subCount(k);
          n.i += s.i;
          n.t += s.t;
        }
        sub.set(path, n);
        return n;
      };
      const total = {i: 0, t: 0};
      for (const k of Object.keys(raw)) {
        total.i += raw[k].i || 0;
        total.t += raw[k].t || 0;
      }
      // Whether a category shows at all (ignoring collapse): listed, and on this map if asked.
      const keepMemo = new Map();
      const keep = (path) => {
        if (keepMemo.has(path)) return keepMemo.get(path);
        keepMemo.set(path, false);
        const c = m.by.get(path);
        let v = !c.hidden;
        if (v && mapOnly) {
          const n = subCount(path);
          v = n.i + n.t > 0;
        }
        keepMemo.set(path, v);
        return v;
      };
      const roots = m.roots.filter(keep);
      const packKey = p.id + ":";
      const packOpen = open.has(packKey);
      rows.push({
        kind: "pack", key: packKey, pack: p.id, path: "", depth: 0, name: p.name || p.id,
        state: stateOf(m, eff, ""), count: total, onMap: Number.isFinite(p.onMap) ? p.onMap : null,
        hasKids: roots.length > 0, open: packOpen, offSeason: false,
      });
      if (!packOpen) continue;
      const walk = (path, depth) => {
        const c = m.by.get(path);
        const key = p.id + ":" + path;
        const kids = m.kids(c).filter(keep);
        const isOpen = open.has(key);
        rows.push({
          kind: c.separator ? "sep" : "cat", key, pack: p.id, path, depth, name: c.display || path,
          state: stateOf(m, eff, path), count: subCount(path), hasKids: kids.length > 0, open: isOpen,
          offSeason: offSeason(c, now),
        });
        if (isOpen) for (const k of kids) walk(k, depth + 1);
      };
      for (const r of roots) walk(r, 1);
    }
    return rows;
  }

  // Which packs were (re)indexed since the last look: status.json's packs[id].built against `prev`
  // ({[id]: built}). A pack seen for the first time counts as changed. Returns {next, changed}.
  function builtChanges(prev, status) {
    const ps = status && typeof status.packs === "object" && status.packs ? status.packs : null;
    if (!ps) return {next: Object.assign({}, prev), changed: []};
    const next = {};
    const changed = [];
    for (const id of Object.keys(ps)) {
      const b = ps[id] && Number.isFinite(ps[id].built) ? ps[id].built : null;
      next[id] = b;
      if (!has(prev, id) || prev[id] !== b) changed.push(id);
    }
    return {next, changed};
  }

  // ---- looks ----

  const LOOK_ROWS = [["icons", "Icons"], ["trails", "Trails"]];
  const LOOK_NAMES = {beacon: "Beacon", gilded: "Gilded", glyph: "Glyph", pack: "Pack"};

  // The two theme rows of the window: each theme as a tiny preview (a waypoint for icons, the
  // trail tile for trails), then Pack, which has no preview. `choice`: themes.json.
  function themeRows(choice) {
    const c = themes.normalize(choice);
    return LOOK_ROWS.map(([row, label]) => ({
      row, label,
      options: themes.CHOICES.map((id) => ({
        id,
        label: LOOK_NAMES[id] || id,
        img: id === "pack" ? null : row === "icons" ? themes.iconPath(id, "waypoint") : themes.trailPath(id, false),
        on: c[row] === id,
      })),
    }));
  }

  const api = {themeRows, treeRows, toggle, countRecords, countLabel, footerText, builtChanges, model, stateOf, effective};
  if (isNode) {
    module.exports = api;
    return;
  }
  root.markerCategories = api;
  if (typeof document === "object") start(root);

  // ---- the page ----

  function start(win) {
    const sdk = win.axidps;
    const store = win.markerStore;
    if (!sdk || typeof sdk.files !== "object" || !sdk.files || !store) return;
    const files = sdk.files;
    const $ = (id) => document.getElementById(id);
    const list = $("list");
    const mapOnlyBtn = $("maponly");
    const foot = $("foottext");
    // The map and counts go beside the title (window status); an axidps without it shows them at
    // the bottom of the page instead.
    const canStatus = !!sdk.window && typeof sdk.window.setStatus === "function";
    $("foot").hidden = canStatus;
    let lastFoot = null;
    function showFooter(text) {
      if (text === lastFoot) return;
      lastFoot = text;
      if (canStatus) sdk.window.setStatus(text);
      else foot.textContent = text;
    }

    const st = {
      packs: [],              // [{id, name, cats}] by name
      installedKey: "",
      choices: {},
      status: {},
      map: null,
      counts: {},             // {[pack]: countRecords(...)} for st.map
      countsFor: null,        // the map st.counts are for
      built: {},              // {[pack]: meta.json's built} as last seen in status.json
      mapOnly: true,
      open: new Set(),        // expanded categories
      closed: new Set(),      // collapsed packs (packs start expanded)
      looks: null,            // themes.json, normalized; null until read
    };
    const mapNames = new Map(); // id -> name, or null once a fetch failed

    // ---- settings: "This map only" and which rows are open ----
    let settingsSeen = false;
    function loadSettings(s) {
      if (settingsSeen || !s || typeof s !== "object") return;
      settingsSeen = true;
      if (typeof s.mapOnly === "boolean") st.mapOnly = s.mapOnly;
      if (Array.isArray(s.open)) st.open = new Set(s.open.filter((k) => typeof k === "string"));
      if (Array.isArray(s.closed)) st.closed = new Set(s.closed.filter((k) => typeof k === "string"));
      render();
    }
    function saveSettings() {
      if (!sdk.settings || typeof sdk.settings.set !== "function") return;
      let open = [...st.open];
      while (open.length && JSON.stringify(open).length > 12000) open = open.slice(0, Math.floor(open.length / 2));
      const cur = typeof sdk.settings.get === "function" ? sdk.settings.get() : {};
      sdk.settings.set(Object.assign({}, cur, {mapOnly: st.mapOnly, open, closed: [...st.closed].slice(0, 200)}));
    }

    // ---- reading ----

    async function loadPacks() {
      const inst = await store.readJson(files, "installed.json", null);
      const ps = inst && typeof inst.packs === "object" && inst.packs ? inst.packs : {};
      const key = JSON.stringify(ps);
      if (key === st.installedKey) return false;
      const out = [];
      for (const id of Object.keys(ps)) {
        const cats = await store.readJson(files, "index/" + id + "/cats.json", []);
        out.push({id, name: (ps[id] && ps[id].name) || id, cats: Array.isArray(cats) ? cats : []});
      }
      out.sort((a, b) => a.name.localeCompare(b.name));
      st.packs = out;
      st.installedKey = key; // only once every read worked, so a failed one is tried again
      return true;
    }

    async function reloadCats(id) {
      const p = st.packs.find((x) => x.id === id);
      if (!p) return;
      const cats = await store.readJson(files, "index/" + id + "/cats.json", []);
      p.cats = Array.isArray(cats) ? cats : [];
    }

    async function loadCounts() {
      const map = st.map;
      const counts = {};
      if (Number.isFinite(map)) {
        for (const p of st.packs) {
          const meta = await store.readJson(files, "index/" + p.id + "/meta.json", null);
          const e = meta && meta.maps && meta.maps[map];
          if (!e) continue;
          const n = Number.isFinite(e.parts) && e.parts > 0 ? e.parts : 1;
          const parts = [];
          for (let i = 0; i < n; i++) {
            parts.push(await store.readJson(files, "index/" + p.id + "/m" + map + (i === 0 ? "" : "." + i) + ".json", null));
          }
          counts[p.id] = countRecords(parts);
        }
      }
      if (st.map === map) {
        st.counts = counts;
        st.countsFor = map;
      }
    }

    function mapName(id) {
      if (!Number.isFinite(id)) return null;
      if (mapNames.has(id)) return mapNames.get(id);
      mapNames.set(id, null);
      fetch("https://api.guildwars2.com/v2/maps/" + id)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j && typeof j.name === "string" && j.name !== "") {
            mapNames.set(id, j.name);
            render();
          }
        })
        .catch(() => { /* stays "Map <id>" */ });
      return null;
    }

    // ---- writing ----

    let writing = Promise.resolve();
    function saveChoices() {
      const snapshot = Object.assign({}, st.choices);
      writing = writing
        .then(() => store.writeJson(files, "choices.json", snapshot))
        .then(() => store.postInbox(files, {type: "choices"}))
        .catch((e) => console.warn("markers: couldn't save choices:", e && e.message ? e.message : e));
    }

    function saveLooks() {
      const snapshot = Object.assign({}, st.looks);
      writing = writing
        .then(() => store.writeJson(files, "themes.json", snapshot))
        .then(() => store.postInbox(files, {type: "themes"}))
        .catch((e) => console.warn("markers: couldn't save the look:", e && e.message ? e.message : e));
    }

    // ---- drawing ----

    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };

    function packCountText(r) {
      const ix = st.status && st.status.indexing;
      if (ix && ix.pack === r.pack) {
        return "indexing" + (Number.isFinite(ix.total) && ix.total > 0 ? " " + (ix.done || 0) + "/" + ix.total : "…");
      }
      if (!Number.isFinite(st.map)) return "";
      const s = st.status && st.status.packs && st.status.packs[r.pack];
      const e = s && s.maps && s.maps[st.map];
      const n = e ? (e.icons || 0) + (e.trails || 0) : 0;
      return n > 0 ? n + " on map" : "not on this map";
    }

    function rowEl(r) {
      const row = el("div", r.kind === "pack" ? "ph" : r.kind === "sep" ? "row sep" : "row");
      row.style.setProperty("--d", String(r.depth));
      const chev = el("span", "chev" + (r.hasKids ? " kids" : "") + (r.hasKids && r.open ? " open" : ""));
      row.appendChild(chev);
      if (r.kind !== "sep") {
        const cb = el("span", "cb" + (r.state === "on" ? " on" : r.state === "part" ? " part" : ""));
        cb.setAttribute("role", "checkbox");
        cb.setAttribute("aria-checked", r.state === "on" ? "true" : r.state === "part" ? "mixed" : "false");
        cb.addEventListener("click", (ev) => {
          ev.stopPropagation();
          flip(r);
        });
        row.appendChild(cb);
      }
      row.appendChild(el("span", r.kind === "pack" ? "n" : "t", r.name));
      let k;
      if (r.kind === "pack") k = packCountText(r);
      else if (r.offSeason) k = "off-season";
      else k = countLabel(r.count);
      row.appendChild(el("span", r.kind === "pack" ? "c" : "k", k));
      row.addEventListener("click", () => {
        if (r.hasKids) {
          const set = r.kind === "pack" ? st.closed : st.open;
          if (set.has(r.key)) set.delete(r.key);
          else set.add(r.key);
          saveSettings();
          render();
        } else if (r.kind === "cat") {
          // a leaf category's row toggles it; a pack header only toggles from its checkbox
          flip(r);
        }
      });
      return row;
    }

    // The Icons and Trails rows: four choices each; a click applies at once.
    function renderLooks() {
      const box = $("looks");
      if (!box) return;
      box.hidden = st.looks === null;
      if (st.looks === null) return;
      const frag = document.createDocumentFragment();
      for (const r of themeRows(st.looks)) {
        const line = el("div", "look");
        line.setAttribute("role", "radiogroup");
        line.setAttribute("aria-label", r.label);
        line.appendChild(el("span", "look-l", r.label));
        const opts = el("div", "look-opts");
        let name = "";
        for (const o of r.options) {
          const b = el("button", "look-o" + (o.img ? "" : " txt") + (o.on ? " on" : ""));
          b.type = "button";
          if (o.img) b.dataset.tip = o.label;
          b.setAttribute("role", "radio");
          b.setAttribute("aria-checked", o.on ? "true" : "false");
          b.setAttribute("aria-label", r.label + ": " + o.label);
          if (o.img) {
            const img = el("img");
            img.src = o.img;
            img.alt = "";
            img.draggable = false;
            b.appendChild(img);
          } else {
            b.textContent = o.label;
          }
          b.addEventListener("click", () => {
            if (st.looks[r.row] === o.id) return;
            st.looks = Object.assign({}, st.looks, {[r.row]: o.id});
            saveLooks();
            renderLooks();
          });
          opts.appendChild(b);
          if (o.on) name = o.label;
        }
        line.appendChild(opts);
        line.appendChild(el("span", "look-n", name));
        frag.appendChild(line);
      }
      box.replaceChildren(frag);
    }

    function flip(r) {
      const p = st.packs.find((x) => x.id === r.pack);
      if (!p) return;
      st.choices = toggle(st.choices, r.key, p.cats);
      saveChoices();
      render();
    }

    function openKeys() {
      const s = new Set(st.open);
      for (const p of st.packs) if (!st.closed.has(p.id + ":")) s.add(p.id + ":");
      return s;
    }

    function render() {
      const rows = treeRows(
        st.packs.map((p) => ({id: p.id, name: p.name, cats: p.cats})),
        st.choices, st.mapOnly, st.countsFor === st.map ? st.counts : {}, {open: openKeys(), now: Date.now()},
      );
      const frag = document.createDocumentFragment();
      let section = null;
      for (const r of rows) {
        if (r.kind === "pack") {
          section = el("div", "pack");
          frag.appendChild(section);
        }
        section.appendChild(rowEl(r));
      }
      if (!st.packs.length) {
        const empty = el("div", "empty");
        empty.appendChild(el("div", "", "No marker packs yet."));
        empty.appendChild(el("div", "dim", "Get some with Packs…"));
        frag.appendChild(empty);
      }
      list.replaceChildren(frag);
      const tick = mapOnlyBtn.querySelector(".cb");
      if (tick) tick.classList.toggle("on", st.mapOnly);
      mapOnlyBtn.setAttribute("aria-pressed", st.mapOnly ? "true" : "false");
      showFooter(footerText(st.status, mapName(st.map)));
    }

    // ---- controls ----

    mapOnlyBtn.addEventListener("click", () => {
      st.mapOnly = !st.mapOnly;
      saveSettings();
      render();
    });
    $("collapse").addEventListener("click", () => {
      st.open = new Set();
      saveSettings();
      render();
    });
    $("packs").addEventListener("click", () => {
      if (sdk.window && typeof sdk.window.toggle === "function") sdk.window.toggle("browser");
    });
    $("close").addEventListener("click", () => {
      if (sdk.window && typeof sdk.window.close === "function") sdk.window.close();
    });

    // ---- polling status.json while the window is shown ----

    let busy = false;
    let ticks = 0;
    async function poll() {
      const status = await store.readStatus(files);
      let dirty = JSON.stringify(status) !== JSON.stringify(st.status);
      st.status = status;
      let recount = false;
      // installed.json at once, then every 5 s
      if (ticks++ % 10 === 0 && await loadPacks()) {
        dirty = true;
        recount = true;
      }
      // a pack indexed since the last look (status carries meta.json's `built`) reloads its
      // categories, even if the indexing came and went between polls or while the window was hidden
      const b = builtChanges(st.built, status);
      st.built = b.next;
      for (const id of b.changed) {
        if (!st.packs.some((p) => p.id === id)) continue;
        await reloadCats(id);
        dirty = true;
        recount = true;
      }
      const map = Number.isFinite(status.map) ? status.map : null;
      if (map !== st.map) {
        st.map = map;
        recount = true;
        dirty = true;
      }
      if (recount) await loadCounts();
      if (dirty) render();
    }
    function tick() {
      if (busy || document.hidden) return;
      busy = true;
      poll().catch((e) => console.warn("markers:", e && e.message ? e.message : e)).then(() => { busy = false; });
    }

    // No rows (so no clicks that save choices.json) until the saved choices are read; a read that
    // fails for any reason but "not found" is tried again rather than taken as no choices.
    function loadChoices() {
      store.readJson(files, "choices.json", {}).then((c) => {
        st.choices = {};
        if (c && typeof c === "object" && !Array.isArray(c)) {
          for (const k of Object.keys(c)) if (typeof c[k] === "boolean") st.choices[k] = c[k];
        }
        render();
        tick();
        setInterval(tick, 500);
        document.addEventListener("visibilitychange", tick);
      }, (e) => {
        console.warn("markers: couldn't read choices:", e && e.message ? e.message : e);
        setTimeout(loadChoices, 2000);
      });
    }
    // The look: no rows to click until themes.json is read (a failed read, not "not found", is
    // tried again rather than taken as the default and written over the player's choice).
    function loadLooks() {
      store.readJson(files, "themes.json", {}).then((c) => {
        st.looks = themes.normalize(c);
        renderLooks();
      }, (e) => {
        console.warn("markers: couldn't read the look:", e && e.message ? e.message : e);
        setTimeout(loadLooks, 2000);
      });
    }
    loadChoices();
    loadLooks();
    render();
    renderLooks();
    // Last: the SDK can hand over saved settings at once, and loadSettings renders, which needs
    // everything above (el, rowEl, ...) to exist already.
    if (typeof sdk.on === "function") sdk.on("settings", loadSettings);
  }
})(typeof window === "object" ? window : this);
