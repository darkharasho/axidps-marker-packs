// Marker Packs: the pack browser's pure parts. The Blish HUD pack list as rows, what each row's
// button does, and the installed.json changes that go with installing, removing and importing.
// Loaded in a page it sets `markerRepo`; under node it is the module's export.
(function (root) {
  "use strict";

  // Fetched directly: `fetch` doesn't follow repo.json's redirect.
  const REPO_URL = "https://mp-repo.blishhud.com/repo-latest.json";

  // The manifest's `network` list (a test keeps them the same). A download, and every redirect it
  // follows, may only go to these.
  const ALLOWED_HOSTS = [
    "mp-repo.blishhud.com",
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "fast.farming-community.eu",
    "moar-loot.web.app",
    "www.heinze.fr",
    "www.tekkitsworkshop.net",
    "cap.blishhud.com",
    "api.guildwars2.com",
  ];

  const IMPORT_HINT = "download it and use Import file";
  const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const str = (v) => (typeof v === "string" ? v.trim() : "");

  // Names a file path can't take on Windows, and "packs" (it would read as installed.json's key).
  const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9]|packs)$/;

  // A pack id: lower case letters, digits and dashes, at most 60 characters. "" for nothing usable.
  function slug(s) {
    let out = str(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
    if (RESERVED.test(out)) out += "-pack";
    return out;
  }

  const noExt = (name) => name.replace(/\.[^.\/\\]*$/, "");

  // repo-latest.json as packs: {id, name, author, sizeMb, maps, version, download, host, info,
  // updated}. Entries without a usable `Download` are dropped; unknown fields are ignored, missing
  // ones read as null (or "" for the author). Ids are unique: the first entry wins.
  function normalizeRepo(json) {
    const out = [];
    const seen = new Set();
    for (const e of Array.isArray(json) ? json : []) {
      if (!isObj(e)) continue;
      const download = str(e.Download);
      let url;
      try { url = new URL(download); } catch (_) { continue; }
      if (url.protocol === "http:") url.protocol = "https:"; // downloads are https only; try it
      if (url.protocol !== "https:") continue;
      const name = str(e.Name) || noExt(str(e.FileName)) || url.hostname;
      const id = slug(noExt(str(e.FileName).split(/[\/\\]/).pop())) || slug(name);
      if (id === "" || seen.has(id)) continue;
      seen.add(id);
      const size = typeof e.Size === "number" ? e.Size : parseFloat(e.Size);
      const version = e.Version === null || e.Version === undefined || e.Version === "" ? null : String(e.Version);
      const updated = /^(19[7-9]\d|2\d{3})-\d\d-\d\d/.test(str(e.LastUpdate)) ? str(e.LastUpdate).slice(0, 10) : null;
      out.push({
        id, name, author: str(e.AuthorName),
        sizeMb: Number.isFinite(size) && size >= 0 ? size : null,
        maps: Array.isArray(e.MapIds) ? e.MapIds.length : null,
        version, download: url.href, host: url.hostname.toLowerCase(),
        info: str(e.Info) || null, updated,
      });
    }
    return out;
  }

  // installed.json's packs, from the whole object or the packs themselves.
  function installedPacks(installed) {
    if (!isObj(installed)) return {};
    if (has(installed, "packs")) return isObj(installed.packs) ? installed.packs : {};
    return installed;
  }

  function installedCount(installed) {
    return Object.keys(installedPacks(installed)).length;
  }

  // A pack row for an installed pack the repository doesn't list (an import, or one it dropped).
  function installedPack(id, entry) {
    const e = isObj(entry) ? entry : {};
    return {
      id, name: str(e.name) || id, author: "", sizeMb: null, maps: null,
      version: e.version === null || e.version === undefined ? null : String(e.version),
      download: null, host: null, info: null, updated: null,
    };
  }

  // Why `pack` can't be downloaded from here, or null if it can.
  function blocked(pack, allowedHosts) {
    if (!pack.download) return "No link; " + IMPORT_HINT;
    if (!/^https:/i.test(pack.download)) return "Not an https link; " + IMPORT_HINT;
    const allowed = new Set([...(allowedHosts || [])].map((h) => String(h).toLowerCase()));
    if (!allowed.has(String(pack.host || "").toLowerCase())) return "Hosted on " + pack.host + "; " + IMPORT_HINT;
    return null;
  }

  // What a row's button does: "install", "update", "remove" or "import" (download it yourself),
  // the badge beside the name, and for "import" why.
  function rowState(pack, installed, allowedHosts) {
    const packs = installedPacks(installed);
    const inst = has(packs, pack.id) && isObj(packs[pack.id]) ? packs[pack.id] : null;
    const why = blocked(pack, allowedHosts);
    if (inst) {
      const newer = inst.source !== "import" && pack.download && pack.version !== null && pack.version !== undefined &&
        String(pack.version) !== String(inst.version === null || inst.version === undefined ? "" : inst.version);
      if (newer && !why) return {action: "update", badge: "Update"};
      if (newer) return {action: "remove", badge: "Installed", reason: "Update " + why[0].toLowerCase() + why.slice(1)};
      return {action: "remove", badge: "Installed"};
    }
    if (why) return {action: "import", badge: null, reason: why};
    return {action: "install", badge: null};
  }

  // The rows of a tab: "repo" lists the repository in its order; "installed" lists installed.json
  // by name, with the repository's details for a pack that came from it.
  function tabRows(tab, packs, installed, allowedHosts) {
    const list = Array.isArray(packs) ? packs : [];
    const row = (pack) => ({pack, state: rowState(pack, installed, allowedHosts)});
    if (tab !== "installed") return list.map(row);
    const byId = new Map(list.map((p) => [p.id, p]));
    const ip = installedPacks(installed);
    const rows = [];
    for (const id of Object.keys(ip)) {
      const e = isObj(ip[id]) ? ip[id] : {};
      const r = e.source !== "import" && byId.get(id);
      rows.push(row(r ? Object.assign({}, r, {name: str(e.name) || r.name}) : installedPack(id, e)));
    }
    return rows.sort((a, b) => a.pack.name.localeCompare(b.pack.name));
  }

  // ---- installed.json: {packs: {[id]: {name, version, source, installedAt, file}}} ----

  function cloneInstalled(installed) {
    const out = isObj(installed) ? Object.assign({}, installed) : {};
    out.packs = Object.assign({}, isObj(out.packs) ? out.packs : {});
    return out;
  }

  function withInstalled(installed, pack, source, now) {
    const out = cloneInstalled(installed);
    out.packs[pack.id] = {
      name: pack.name || pack.id,
      version: pack.version === undefined ? null : pack.version,
      source, installedAt: now, file: "packs/" + pack.id + ".taco",
    };
    return out;
  }

  function withoutInstalled(installed, id) {
    const out = cloneInstalled(installed);
    delete out.packs[id];
    return out;
  }

  function withName(installed, id, name) {
    const out = cloneInstalled(installed);
    if (isObj(out.packs[id])) out.packs[id] = Object.assign({}, out.packs[id], {name});
    return out;
  }

  // ---- importing ----

  // The smallest n with neither an installed pack "import-<n>" nor a file "import-<n>.*" in packs/.
  function nextImportN(installed, packFiles) {
    const used = new Set(Object.keys(installedPacks(installed)).map((k) => k.toLowerCase()));
    for (const f of packFiles || []) used.add(noExt(String(f)).toLowerCase());
    let n = 1;
    while (used.has("import-" + n)) n++;
    return n;
  }

  const PLACEHOLDER = /^Imported pack \d+$/;

  // An imported pack's name: its first top-level category's display name (separators skipped).
  function importName(cats, fallback) {
    const list = Array.isArray(cats) ? cats : [];
    const top = list.find((c) => isObj(c) && (c.parent === null || c.parent === undefined) && !c.separator);
    const name = top ? str(top.display) : "";
    return name !== "" ? name.slice(0, 80) : fallback;
  }

  // An imported pack still on its placeholder name, indexed since (`built` from status.json).
  function needsName(entry, built) {
    return isObj(entry) && entry.source === "import" && PLACEHOLDER.test(str(entry.name)) && Number.isFinite(built);
  }

  // ---- text ----

  // A download's error (axidps.files messages) as the row says it.
  function downloadError(msg) {
    const m = typeof msg === "string" ? msg : "";
    const host = /^not allowed: (.+)$/.exec(m);
    if (host) return "Redirects to " + host[1] + "; " + IMPORT_HINT;
    if (m === "too many redirects") return "Too many redirects; " + IMPORT_HINT;
    if (m === "https only") return "Redirects to a link that isn't https; " + IMPORT_HINT;
    if (m === "over quota") return "Not enough room: plugins keep at most 1 GB";
    if (m === "busy") return "Already downloading";
    return m ? "Download failed: " + m : "Download failed";
  }

  function sizeText(mb) {
    if (!Number.isFinite(mb) || mb <= 0) return "";
    return mb < 1 ? Math.max(0.1, Math.round(mb * 10) / 10).toFixed(1) + " MB" : Math.round(mb) + " MB";
  }

  // A version people can read ("2026.11.28", "v1.2"); asset ids and links aren't.
  function versionText(v) {
    const s = str(v);
    if (s === "" || s.length > 24 || /[\/:\s]/.test(s) || /^\d{6,}$/.test(s)) return "";
    return /^v/i.test(s) ? s : "v" + s;
  }

  // "author · size · maps · version" (the update date when the version isn't readable).
  function metaLine(pack) {
    const p = isObj(pack) ? pack : {};
    const parts = [];
    if (str(p.author)) parts.push(str(p.author));
    const size = sizeText(p.sizeMb);
    if (size) parts.push(size);
    if (Number.isFinite(p.maps) && p.maps > 0) parts.push(p.maps + (p.maps === 1 ? " map" : " maps"));
    const v = versionText(p.version) || str(p.updated);
    if (v) parts.push(v);
    return parts.join(" · ");
  }

  const api = {
    REPO_URL, ALLOWED_HOSTS, slug, normalizeRepo, installedPacks, installedCount, installedPack, rowState, tabRows,
    withInstalled, withoutInstalled, withName, nextImportN, importName, needsName, downloadError, metaLine,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerRepo = api;
})(typeof window === "object" ? window : this);
