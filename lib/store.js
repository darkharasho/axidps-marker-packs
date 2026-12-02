// Marker Packs: small helpers over the plugin's file storage (axidps.files).
// The windows talk through files here: `inbox/` carries messages, `status.json` carries state.
// Loaded in a page it sets `markerStore`; under node it is the module's export.
(function (root) {
  "use strict";

  // The host's error for a file or folder that isn't there.
  const isNotFound = (e) => !!e && e.message === "not found";

  // A file's JSON, or `fallback` if the file isn't there or doesn't parse. Any other failure to
  // read it ("no answer", "no storage", "failed"...) is thrown: the caller mustn't take the
  // fallback as the file's content and write it back over the real one.
  async function readJson(files, path, fallback) {
    let text;
    try {
      text = await files.read(path, "text");
    } catch (e) {
      if (isNotFound(e)) return fallback;
      throw e;
    }
    try {
      return JSON.parse(text);
    } catch (_) {
      return fallback;
    }
  }

  async function writeJson(files, path, value) {
    return files.write(path, JSON.stringify(value));
  }

  const join = (dir, name) => (dir === "" ? name : dir.replace(/\/$/, "") + "/" + name);

  // Every file under `dir`, as full paths, sorted. A folder that can't be listed (for example one
  // nested deeper than a path may go) is skipped. At the top level the `index/` tree is skipped.
  async function listDeep(files, dir) {
    const out = [];
    const stack = [dir.replace(/\/$/, "")];
    while (stack.length) {
      const d = stack.pop();
      let entries;
      try {
        entries = await files.list(d);
      } catch (_) {
        continue;
      }
      for (const e of entries) {
        if (d === "" && e.name === "index") continue;
        const p = join(d, e.name);
        if (e.dir) stack.push(p);
        else out.push(p);
      }
    }
    return out.sort();
  }

  async function postInbox(files, msg) {
    const name = Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".json";
    await files.write("inbox/" + name, JSON.stringify(msg));
    return name;
  }

  // Messages oldest first; each file is removed after it is read, even if it doesn't parse.
  async function takeInbox(files) {
    let entries;
    try {
      entries = await files.list("inbox");
    } catch (_) {
      return [];
    }
    const names = entries.filter((e) => !e.dir && /\.json$/.test(e.name)).map((e) => e.name).sort();
    const msgs = [];
    for (const name of names) {
      const path = "inbox/" + name;
      let text = null;
      try { text = await files.read(path, "text"); } catch (_) { /* unreadable: just remove it */ }
      try { await files.remove(path); } catch (_) { /* already gone */ }
      if (text === null) continue;
      try { msgs.push(JSON.parse(text)); } catch (_) { /* skip a broken message */ }
    }
    return msgs;
  }

  async function readStatus(files) {
    const s = await readJson(files, "status.json", null);
    const o = s && typeof s === "object" && !Array.isArray(s) ? s : {};
    if (!Number.isFinite(o.rev)) o.rev = 0;
    return o;
  }

  // Merges `patch` into status.json and bumps `rev`; resolves to the new status.
  async function writeStatus(files, patch) {
    const old = await readStatus(files);
    const s = Object.assign({}, old, patch);
    s.rev = old.rev + 1;
    await writeJson(files, "status.json", s);
    return s;
  }

  const api = {isNotFound, readJson, writeJson, listDeep, postInbox, takeInbox, readStatus, writeStatus};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerStore = api;
})(typeof window === "object" ? window : this);
