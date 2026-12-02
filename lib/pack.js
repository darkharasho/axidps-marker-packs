// Marker Packs: the pack model (pure, tested with node).
// Turns parsed pack XML (see xml.js) into a category tree, POIs and trails.
// The element tree can be nested without limit, so it is walked with an explicit stack.
// Loaded in a page it sets `markerPack`; under node it is the module's export.
(function (root) {
  "use strict";

  // Attributes that describe the category itself and are not inherited by markers.
  const STRUCTURAL = {name: 1, displayname: 1, isseparator: 1, defaulttoggle: 1, ishidden: 1};

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // Categories nested deeper than this are ignored (their paths would grow without bound).
  const MAX_DEPTH = 64;
  const truthy = (v) => v === "1" || (typeof v === "string" && v.toLowerCase() === "true");

  function num(v) {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }

  // FNV-1a 32-bit as hex with an `h` prefix; the same on every run.
  function hash(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return "h" + h.toString(16).padStart(8, "0");
  }

  function guidOf(attrs, fallbackKey) {
    const g = attrs && typeof attrs.guid === "string" ? attrs.guid : "";
    return g !== "" ? g : hash(String(fallbackKey));
  }

  function newCat(path, name, parent) {
    return {path, name, display: name, parent, attrs: {}, defaultOn: true, separator: false, hidden: false, children: []};
  }

  // Makes the category at `path` and any missing ancestors; returns it.
  function ensureCat(cats, path) {
    let cat = cats.get(path);
    if (cat) return cat;
    const parts = path.split(".");
    let parent = null;
    for (let i = 0; i < parts.length; i++) {
      const p = parts.slice(0, i + 1).join(".");
      cat = cats.get(p);
      if (!cat) {
        cat = newCat(p, parts[i], parent);
        cats.set(p, cat);
        if (parent) cats.get(parent).children.push(p);
      }
      parent = p;
    }
    return cat;
  }

  function applyCatElement(cat, attrs) {
    if (typeof attrs.name === "string" && attrs.name !== "") cat.name = attrs.name;
    cat.display = attrs.displayname || attrs.name || cat.display;
    if (has(attrs, "defaulttoggle")) cat.defaultOn = attrs.defaulttoggle.toLowerCase() !== "false";
    if (has(attrs, "isseparator")) cat.separator = truthy(attrs.isseparator.toLowerCase());
    if (has(attrs, "ishidden")) cat.hidden = truthy(attrs.ishidden.toLowerCase());
    for (const k of Object.keys(attrs)) if (!has(STRUCTURAL, k)) cat.attrs[k] = attrs[k];
  }

  function readPack(docs) {
    const cats = new Map();
    const raw = [];
    const stack = [];
    const depthOf = (p) => (p === "" ? 0 : p.split(".").length);
    for (let i = docs.length - 1; i >= 0; i--) if (docs[i]) stack.push({node: docs[i], cat: ""});
    while (stack.length) {
      const {node, cat} = stack.pop();
      let childCat = cat;
      if (node.name === "markercategory") {
        const name = String((node.attrs && node.attrs.name) || "").trim();
        if (name !== "" && depthOf(cat) < MAX_DEPTH) {
          const path = (cat ? cat + "." : "") + name.toLowerCase();
          const c = ensureCat(cats, path);
          c.name = name;
          c.display = name;
          applyCatElement(c, node.attrs);
          childCat = path;
        }
      } else if (node.name === "poi" || node.name === "trail") {
        raw.push({kind: node.name, attrs: node.attrs || {}});
        continue;
      }
      const kids = node.children || [];
      for (let i = kids.length - 1; i >= 0; i--) stack.push({node: kids[i], cat: childCat});
    }

    function resolve(path, own) {
      const chain = [];
      for (let p = path; p; p = cats.get(p).parent) chain.push(cats.get(p));
      const attrs = {};
      for (let i = chain.length - 1; i >= 0; i--) Object.assign(attrs, chain[i].attrs);
      for (const k of Object.keys(own)) if (k !== "type") attrs[k] = own[k];
      return attrs;
    }

    const pois = [];
    const trails = [];
    for (const m of raw) {
      const own = m.attrs;
      const type = String(own.type || "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
      const path = type;
      if (path !== "") ensureCat(cats, path);
      const attrs = path !== "" ? resolve(path, own) : Object.assign({}, own);
      delete attrs.type;
      const mapN = Number.parseInt(own.mapid, 10);
      const map = Number.isFinite(mapN) && mapN > 0 ? mapN : null;
      if (m.kind === "poi") {
        const pos = [num(own.xpos), num(own.ypos), num(own.zpos)];
        pois.push({guid: guidOf(own, ["poi", path, map, pos[0], pos[1], pos[2]].join("|")), cat: path, map, pos, attrs});
      } else {
        const file = own.traildata || "";
        trails.push({guid: guidOf(own, ["trail", path, file].join("|")), cat: path, map: null, file, attrs});
      }
    }
    return {cats, pois, trails};
  }

  const api = {readPack, guidOf};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerPack = api;
})(typeof window === "object" ? window : this);
