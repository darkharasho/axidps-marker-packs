// Marker Packs: turns a stored pack into per-map index files (tested with node).
// Reads `packs/<id>.taco/` through axidps.files and writes `index/<id>/`:
//   cats.json, meta.json and m<map>.json (more parts as m<map>.1.json, ... when one would be too big).
// Loaded in a page it sets `markerIndexer`; under node it is the module's export.
(function (root) {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const {parseXml} = isNode ? require("./xml.js") : root.markerXml;
  const {readPack} = isNode ? require("./pack.js") : root.markerPack;
  const {trlMap} = isNode ? require("./trl.js") : root.markerTrl;
  const {listDeep, writeJson} = isNode ? require("./store.js") : root.markerStore;

  // `write` takes at most 8 MiB; keep a margin for the wrapper object.
  const MAX_BYTES = 8 * 1024 * 1024 - 1024;
  const PATH_ATTRS = ["iconfile", "texture", "traildata"];
  const yieldNow = () => new Promise((r) => setTimeout(r, 0));
  const byteLength = (s) => new TextEncoder().encode(s).length;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // Resolves a path from pack XML against the archive's entries (case and slashes don't matter).
  function makeResolver(prefix, entries) {
    const byLower = new Map();
    for (const p of entries) {
      const rel = p.slice(prefix.length);
      const k = rel.toLowerCase();
      if (!byLower.has(k)) byLower.set(k, p);
    }
    return (value) => {
      if (typeof value !== "string" || value === "") return value;
      const k = value.replace(/\\/g, "/").replace(/^(\.?\/)+/, "").toLowerCase();
      return byLower.get(k) || value;
    };
  }

  function resolveAttrs(attrs, resolve) {
    const a = Object.assign({}, attrs);
    for (const k of PATH_ATTRS) if (has(a, k)) a[k] = resolve(a[k]);
    return a;
  }

  // Splits entries into parts that each serialise under `maxBytes`.
  function partsOf(pois, trails, maxBytes) {
    const parts = [];
    let cur = {pois: [], trails: []};
    let size = 32;
    const add = (kind, e) => {
      const n = byteLength(JSON.stringify(e)) + 1;
      if (size + n > maxBytes && (cur.pois.length || cur.trails.length)) {
        parts.push(cur);
        cur = {pois: [], trails: []};
        size = 32;
      }
      cur[kind].push(e);
      size += n;
    };
    for (const e of pois) add("pois", e);
    for (const e of trails) add("trails", e);
    parts.push(cur);
    return parts;
  }

  async function indexPack(files, packId, opts) {
    const {yieldEvery = 1, onProgress, maxBytes = MAX_BYTES} = opts || {};
    const prefix = "packs/" + packId + ".taco/";
    const out = "index/" + packId + "/";
    const entries = await listDeep(files, prefix);
    const entrySet = new Set(entries);
    const resolve = makeResolver(prefix, entries);

    // Only .xml files are parsed; a file that can't be read or parsed is skipped.
    const xmlFiles = entries.filter((p) => /\.xml$/i.test(p));
    const docs = [];
    let done = 0;
    for (const p of xmlFiles) {
      try {
        docs.push(parseXml(await files.read(p, "text")));
      } catch (_) { /* skip */ }
      done++;
      if (onProgress) onProgress({done, total: xmlFiles.length, file: p});
      if (done % Math.max(1, yieldEvery) === 0) await yieldNow();
    }

    const pack = readPack(docs);
    const byMap = new Map();
    const bucket = (map) => {
      if (!byMap.has(map)) byMap.set(map, {pois: [], trails: []});
      return byMap.get(map);
    };
    for (const p of pack.pois) {
      if (p.map === null) continue;
      bucket(p.map).pois.push({g: packId + ":" + p.guid, c: p.cat, p: p.pos, a: resolveAttrs(p.attrs, resolve)});
    }
    const trlCache = new Map();
    let n = 0;
    for (const t of pack.trails) {
      const file = resolve(t.file);
      if (!trlCache.has(file)) {
        let map = null;
        if (entrySet.has(file)) {
          try { map = trlMap(await files.read(file)); } catch (_) { /* unreadable */ }
        }
        trlCache.set(file, Number.isFinite(map) && map > 0 ? map : null);
      }
      const map = trlCache.get(file);
      if (map !== null) bucket(map).trails.push({g: packId + ":" + t.guid, c: t.cat, f: file, a: resolveAttrs(t.attrs, resolve)});
      if (++n % Math.max(1, yieldEvery) === 0) await yieldNow();
    }

    let old = [];
    try { old = (await files.list(out.slice(0, -1))).map((e) => e.name); } catch (_) { /* first build */ }

    const maps = {};
    const meta = {};
    const written = new Set();
    for (const map of [...byMap.keys()].sort((a, b) => a - b)) {
      const {pois, trails} = byMap.get(map);
      const parts = partsOf(pois, trails, maxBytes);
      for (let i = 0; i < parts.length; i++) {
        const name = i === 0 ? "m" + map + ".json" : "m" + map + "." + i + ".json";
        await writeJson(files, out + name, parts[i]);
        written.add(name);
      }
      maps[map] = {icons: pois.length, trails: trails.length};
      meta[map] = {icons: pois.length, trails: trails.length, parts: parts.length};
    }

    // A category's festival is its own `festival` attribute, else its nearest ancestor's.
    const festivalOf = (c) => {
      for (let k = c; k; k = k.parent !== null ? pack.cats.get(k.parent) : null) {
        if (k.attrs && typeof k.attrs.festival === "string") {
          const v = k.attrs.festival.split(",").map((s) => s.trim().toLowerCase()).filter((s) => s !== "").join(",");
          return v === "" ? null : v;
        }
      }
      return null;
    };
    const cats = [...pack.cats.values()].map((c) => ({
      path: c.path, display: c.display, parent: c.parent,
      defaultOn: c.defaultOn, separator: c.separator, hidden: c.hidden, children: c.children,
      festival: festivalOf(c),
    }));
    await writeJson(files, out + "cats.json", cats);
    await writeJson(files, out + "meta.json", {built: Date.now(), maps: meta});
    for (const name of old) {
      if (/^m\d+(\.\d+)?\.json$/.test(name) && !written.has(name)) {
        try { await files.remove(out + name); } catch (_) { /* gone already */ }
      }
    }
    return {maps, cats: cats.length};
  }

  const api = {indexPack};
  if (isNode) module.exports = api;
  else root.markerIndexer = api;
})(typeof window === "object" ? window : this);
