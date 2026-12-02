// Marker Packs: the pack browser window. Lists the Blish HUD pack list and the installed packs;
// installs, updates and removes them, and imports a pack file from the player's PC. The engine (in
// the pop-up) indexes a pack when told through the inbox. The pure parts are in lib/repo.js.
(function (root) {
  "use strict";

  if (typeof document !== "object") return;
  start(root);

  function start(win) {
    const sdk = win.axidps;
    const store = win.markerStore;
    const repo = win.markerRepo;
    if (!sdk || typeof sdk.files !== "object" || !sdk.files || !store || !repo) return;
    const files = sdk.files;
    const $ = (id) => document.getElementById(id);
    const list = $("list");
    const note = $("note");
    const tabRepo = $("tab-repo");
    const tabInstalled = $("tab-installed");
    const warn = (what, e) => console.warn("markers: " + what + ":", e && e.message ? e.message : e);

    const REFRESH_MS = 30 * 60 * 1000;

    const st = {
      tab: "repo",
      packs: [],          // the pack list, normalized
      repoState: "",      // "" | "loading" | "stale" (showing the saved copy) | "failed" (nothing to show)
      repoAt: 0,          // when the list was last fetched or tried
      installed: {packs: {}},
      loaded: false,      // installed.json and packs/ have been read once; Import and Install wait for it
      packFiles: [],      // names in packs/, for picking an import's number
      status: {},
      jobs: new Map(),    // id -> {got, total} while downloading
      errors: new Map(),  // id -> the row's error
      removing: new Set(),
      confirm: null,      // the id whose Remove asks again
      importNote: "",
      importing: false,
      named: new Map(),   // id -> the `built` a rename was last tried for
    };

    // ---- the pack list ----

    async function loadRepo() {
      if (st.repoState === "loading") return;
      st.repoState = "loading";
      render();
      if (!st.packs.length) {
        // only a cache: a read that fails just means fetching the list without it
        const cache = await store.readJson(files, "repo-cache.json", null).catch(() => null);
        if (cache && Array.isArray(cache.entries)) st.packs = repo.normalizeRepo(cache.entries);
        render();
      }
      try {
        const r = await fetch(repo.REPO_URL, {cache: "no-store"});
        if (!r.ok) throw new Error("HTTP " + r.status);
        const json = await r.json();
        const packs = repo.normalizeRepo(json);
        if (!packs.length) throw new Error("no packs in the list");
        st.packs = packs;
        st.repoState = "";
        store.writeJson(files, "repo-cache.json", {fetched: Date.now(), entries: json})
          .catch((e) => warn("couldn't save the pack list", e));
      } catch (e) {
        warn("couldn't fetch the pack list", e);
        st.repoState = st.packs.length ? "stale" : "failed";
      }
      st.repoAt = Date.now();
      render();
    }

    // ---- installed.json: read-modify-write, one change at a time ----

    let writing = Promise.resolve();
    function changeInstalled(fn) {
      const job = writing.then(async () => {
        const cur = await store.readJson(files, "installed.json", null);
        const next = fn(cur);
        await store.writeJson(files, "installed.json", next);
        st.installed = next;
      });
      writing = job.catch(() => {});
      return job;
    }

    // Throws if installed.json or packs/ can't be read (anything but "not found"), keeping the last.
    async function loadInstalled() {
      const inst = await store.readJson(files, "installed.json", null);
      let names;
      try {
        names = (await files.list("packs")).filter((e) => !e.dir).map((e) => e.name);
      } catch (e) {
        if (!store.isNotFound(e)) throw e;
        names = [];
      }
      st.installed = inst && typeof inst === "object" ? inst : {packs: {}};
      st.packFiles = names;
      st.loaded = true;
    }

    // ---- actions ----

    async function install(pack) {
      if (!st.loaded || st.jobs.has(pack.id)) return;
      st.errors.delete(pack.id);
      st.jobs.set(pack.id, {got: 0, total: null});
      render();
      try {
        await files.download(pack.download, "packs/" + pack.id + ".taco", {
          onProgress: (got, total) => {
            st.jobs.set(pack.id, {got, total});
            renderSoon();
          },
        });
        await changeInstalled((cur) => repo.withInstalled(cur, pack, "repo", Date.now()));
        await store.postInbox(files, {type: "reindex", pack: pack.id});
      } catch (e) {
        st.errors.set(pack.id, repo.downloadError(e && e.message));
      }
      st.jobs.delete(pack.id);
      render();
    }

    async function remove(pack) {
      const id = pack.id;
      if (st.removing.has(id) || st.jobs.has(id)) return;
      if (st.confirm !== id) {
        st.confirm = id;
        setTimeout(() => {
          if (st.confirm === id) {
            st.confirm = null;
            render();
          }
        }, 4000);
        render();
        return;
      }
      st.confirm = null;
      st.errors.delete(id);
      st.removing.add(id);
      render();
      try {
        await changeInstalled((cur) => repo.withoutInstalled(cur, id));
        await store.postInbox(files, {type: "removed", pack: id});
        for (const path of ["packs/" + id + ".taco", "index/" + id]) {
          try {
            await files.remove(path);
          } catch (e) {
            if (!e || e.message !== "not found") warn("couldn't remove " + path, e);
          }
        }
        st.packFiles = st.packFiles.filter((n) => n.toLowerCase() !== (id + ".taco").toLowerCase());
      } catch (e) {
        st.errors.set(id, "Couldn't remove it: " + (e && e.message ? e.message : e));
      }
      st.removing.delete(id);
      render();
    }

    // Runs straight from the click: files.import needs a click just before.
    function importFile() {
      // Before installed.json is read, the next import number isn't known: it could replace an import.
      if (st.importing || !st.loaded) return;
      const n = repo.nextImportN(st.installed, st.packFiles);
      const id = "import-" + n;
      st.importing = true;
      st.importNote = "";
      let picked;
      try {
        picked = files.import("packs/" + id + ".taco");
      } catch (e) {
        picked = Promise.reject(e);
      }
      render();
      picked
        .then(async () => {
          st.packFiles.push(id + ".taco");
          await changeInstalled((cur) => repo.withInstalled(cur, {id, name: "Imported pack " + n, version: null}, "import", Date.now()));
          await store.postInbox(files, {type: "reindex", pack: id});
          st.tab = "installed";
        })
        .catch((e) => {
          const m = e && e.message ? e.message : String(e);
          if (m !== "cancelled") st.importNote = "Couldn't import it: " + m;
        })
        .then(() => {
          st.importing = false;
          render();
        });
    }

    // An imported pack takes its top category's name once it is indexed.
    async function nameImports() {
      const packs = repo.installedPacks(st.installed);
      const built = (id) => {
        const s = st.status && st.status.packs && st.status.packs[id];
        return s && Number.isFinite(s.built) ? s.built : null;
      };
      for (const id of Object.keys(packs)) {
        const b = built(id);
        if (!repo.needsName(packs[id], b) || st.named.get(id) === b) continue;
        st.named.set(id, b);
        const cats = await store.readJson(files, "index/" + id + "/cats.json", null);
        const name = repo.importName(cats, packs[id].name);
        if (name === packs[id].name) continue;
        // only if it still has its placeholder name (withName leaves a missing pack out)
        await changeInstalled((cur) => {
          const e = repo.installedPacks(cur)[id];
          return repo.withName(cur, id, repo.needsName(e, b) ? name : e && e.name);
        });
        render();
      }
    }

    // ---- drawing ----

    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };

    function hue(id) {
      let h = 0;
      for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
      return h;
    }

    function initial(name) {
      const m = /[\p{L}\p{N}]/u.exec(name || "");
      return m ? m[0].toUpperCase() : "◆";
    }

    function indexingText(id) {
      const ix = st.status && st.status.indexing;
      if (!ix || ix.pack !== id) return "";
      return "indexing" + (Number.isFinite(ix.total) && ix.total > 0 ? " " + (ix.done || 0) + "/" + ix.total : "…");
    }

    function button(r) {
      const p = r.pack;
      const job = st.jobs.get(p.id);
      if (job) {
        const pct = Number.isFinite(job.total) && job.total > 0 ? Math.min(99, Math.floor(job.got / job.total * 100)) + "%" : "…";
        const b = el("button", "gd-btn ghost", pct);
        b.disabled = true;
        return b;
      }
      if (st.removing.has(p.id)) {
        const b = el("button", "gd-btn ghost", "Removing…");
        b.disabled = true;
        return b;
      }
      let b;
      switch (r.state.action) {
        case "install":
          b = el("button", "gd-btn", "Install");
          b.disabled = !st.loaded;
          b.addEventListener("click", () => install(p));
          break;
        case "update":
          b = el("button", "gd-btn pri", "Update");
          b.disabled = !st.loaded;
          b.addEventListener("click", () => install(p));
          break;
        case "import":
          b = el("button", "gd-btn ghost", "Import file…");
          b.title = "Add the pack file once you have downloaded it";
          b.disabled = !st.loaded;
          b.addEventListener("click", importFile);
          break;
        default:
          b = el("button", st.confirm === p.id ? "gd-btn warn" : "gd-btn ghost", st.confirm === p.id ? "Remove?" : "Remove");
          if (st.confirm === p.id) b.title = "Click again to remove the pack and its markers";
          b.addEventListener("click", () => remove(p));
      }
      b.type = "button";
      return b;
    }

    function rowEl(r) {
      const p = r.pack;
      const item = el("div", "gd-item");
      const thumb = el("div", "gd-thumb", initial(p.name));
      thumb.style.setProperty("--h", String(hue(p.id)));
      item.appendChild(thumb);
      const meta = el("div", "gd-meta");
      const line = el("div");
      line.appendChild(el("span", "gd-name", p.name));
      if (r.state.badge) line.appendChild(el("span", r.state.badge === "Update" ? "gd-badge up" : "gd-badge", r.state.badge));
      meta.appendChild(line);
      const sub = [repo.metaLine(p) || (p.download ? "" : "Imported file"), indexingText(p.id)].filter((s) => s !== "");
      if (sub.length) meta.appendChild(el("div", "gd-sub", sub.join(" · ")));
      const job = st.jobs.get(p.id);
      if (job) {
        const bar = el("div", "gd-bar");
        const fill = el("i");
        const f = Number.isFinite(job.total) && job.total > 0 ? Math.min(1, job.got / job.total) : 0;
        fill.style.setProperty("--p", (f * 100).toFixed(1) + "%");
        bar.appendChild(fill);
        meta.appendChild(bar);
      }
      if (st.errors.has(p.id)) meta.appendChild(el("div", "gd-err", st.errors.get(p.id)));
      else if (r.state.reason) meta.appendChild(el("div", "gd-why", r.state.reason));
      item.appendChild(meta);
      item.appendChild(button(r));
      return item;
    }

    function noteText() {
      if (st.importNote) return st.importNote;
      if (st.tab !== "repo") return "";
      if (st.repoState === "stale") return "Couldn't refresh the pack list; showing the last one.";
      return "";
    }

    let soon = 0;
    function renderSoon() {
      if (soon) return;
      soon = setTimeout(() => {
        soon = 0;
        render();
      }, 150);
    }

    function render() {
      if (soon) {
        clearTimeout(soon);
        soon = 0;
      }
      tabRepo.classList.toggle("on", st.tab === "repo");
      tabInstalled.classList.toggle("on", st.tab === "installed");
      tabRepo.setAttribute("aria-selected", st.tab === "repo" ? "true" : "false");
      tabInstalled.setAttribute("aria-selected", st.tab === "installed" ? "true" : "false");
      tabInstalled.textContent = "Installed · " + repo.installedCount(st.installed);
      const n = noteText();
      note.textContent = n;
      note.hidden = n === "";
      const rows = repo.tabRows(st.tab, st.packs, st.installed, repo.ALLOWED_HOSTS);
      const frag = document.createDocumentFragment();
      for (const r of rows) frag.appendChild(rowEl(r));
      if (!rows.length) {
        const empty = el("div", "gd-empty");
        if (st.tab === "installed") {
          empty.appendChild(el("div", "", "No packs installed yet."));
          empty.appendChild(el("div", "gd-dim", "Install one from Repository, or use Import file."));
        } else if (st.repoState === "failed") {
          empty.appendChild(el("div", "", "Couldn't load the pack list."));
          const retry = el("button", "gd-btn ghost", "Try again");
          retry.type = "button";
          retry.style.marginTop = "8px";
          retry.addEventListener("click", loadRepo);
          empty.appendChild(retry);
        } else {
          empty.appendChild(el("div", "gd-dim", "Loading the pack list…"));
        }
        frag.appendChild(empty);
      }
      list.replaceChildren(frag);
      $("import").disabled = st.importing || !st.loaded;
    }

    // ---- controls ----

    tabRepo.addEventListener("click", () => {
      st.tab = "repo";
      st.importNote = "";
      if (st.repoState === "stale" || st.repoState === "failed" || Date.now() - st.repoAt > REFRESH_MS) loadRepo();
      render();
    });
    tabInstalled.addEventListener("click", () => {
      st.tab = "installed";
      st.importNote = "";
      render();
    });
    $("import").addEventListener("click", importFile);
    $("close").addEventListener("click", () => {
      if (sdk.window && typeof sdk.window.close === "function") sdk.window.close();
    });

    // ---- polling status.json (and installed.json every 5 s) while the window is shown ----

    let busy = false;
    let ticks = 0;
    async function poll() {
      const status = await store.readStatus(files);
      let dirty = JSON.stringify(status.indexing || null) !== JSON.stringify(st.status.indexing || null);
      st.status = status;
      if (ticks++ % 10 === 0) {
        const before = JSON.stringify(st.installed);
        const wasLoaded = st.loaded;
        await writing;
        await loadInstalled();
        // also on the first good read, which turns Import and Install on
        if (JSON.stringify(st.installed) !== before || st.loaded !== wasLoaded) dirty = true;
      }
      await nameImports();
      if (dirty) render();
    }
    function tick() {
      if (busy || document.hidden) return;
      busy = true;
      poll().catch((e) => warn("poll", e)).then(() => { busy = false; });
    }

    render();
    loadInstalled().then(render, (e) => warn("couldn't read installed.json", e));
    loadRepo();
    setInterval(tick, 500);
    document.addEventListener("visibilitychange", () => {
      tick();
      if (!document.hidden && Date.now() - st.repoAt > REFRESH_MS) loadRepo();
    });
  }
})(typeof window === "object" ? window : this);
