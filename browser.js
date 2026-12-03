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
    const q = $("q");
    const qClear = $("q-clear");
    const chips = $("chips");
    const sortRow = $("sortrow");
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
      query: "",          // the search, kept across tabs
      sort: repo.normalizeSort(null), // the Repository tab's order (window settings)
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

    function initial(name) {
      const m = /[\p{L}\p{N}]/u.exec(name || "");
      return m ? m[0].toUpperCase() : "#";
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
        const b = el("button", "ghost", pct);
        b.disabled = true;
        return b;
      }
      if (st.removing.has(p.id)) {
        const b = el("button", "ghost", "Removing…");
        b.disabled = true;
        return b;
      }
      let b;
      switch (r.state.action) {
        case "install":
          b = el("button", "", "Install");
          b.disabled = !st.loaded;
          b.addEventListener("click", () => install(p));
          break;
        case "update":
          b = el("button", "pri", "Update");
          b.disabled = !st.loaded;
          b.addEventListener("click", () => install(p));
          break;
        case "import":
          b = el("button", "", "Import file…");
          b.dataset.tip = "Add the pack file once you have downloaded it";
          b.disabled = !st.loaded;
          b.addEventListener("click", importFile);
          break;
        default:
          b = el("button", st.confirm === p.id ? "warn" : "", st.confirm === p.id ? "Remove?" : "Remove");
          if (st.confirm === p.id) b.dataset.tip = "Click again to remove the pack and its markers";
          b.addEventListener("click", () => remove(p));
      }
      b.type = "button";
      return b;
    }

    function rowEl(r) {
      const p = r.pack;
      const item = el("div", "item");
      item.appendChild(el("div", "thumb", initial(p.name)));
      const meta = el("div", "meta");
      const line = el("div");
      line.appendChild(el("span", "name", p.name));
      if (r.state.badge) line.appendChild(el("span", r.state.badge === "Update" ? "badge up" : "badge", r.state.badge));
      meta.appendChild(line);
      const sub = [repo.metaLine(p) || (p.download ? "" : "Imported file"), indexingText(p.id)].filter((s) => s !== "");
      if (sub.length) {
        // each part kept whole, so a long line wraps between parts
        const line2 = el("div", "sub");
        sub.join(" · ").split(" · ").forEach((part, i) => {
          if (i) line2.appendChild(document.createTextNode(" · "));
          line2.appendChild(el("span", "", part));
        });
        meta.appendChild(line2);
      }
      const job = st.jobs.get(p.id);
      if (job) {
        const bar = el("div", "progress");
        const fill = el("i");
        const f = Number.isFinite(job.total) && job.total > 0 ? Math.min(1, job.got / job.total) : 0;
        fill.style.setProperty("--p", (f * 100).toFixed(1) + "%");
        bar.appendChild(fill);
        meta.appendChild(bar);
      }
      if (st.errors.has(p.id)) meta.appendChild(el("div", "err", st.errors.get(p.id)));
      else if (r.state.reason) meta.appendChild(el("div", "why", r.state.reason));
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
      renderSearch();
      sortRow.hidden = st.tab !== "repo";
      const opts = {sort: st.sort, query: st.query};
      const rows = repo.tabRows(st.tab, st.packs, st.installed, repo.ALLOWED_HOSTS, opts);
      const all = st.query.trim() === "" ? rows.length
        : repo.tabRows(st.tab, st.packs, st.installed, repo.ALLOWED_HOSTS, {sort: st.sort}).length;
      const frag = document.createDocumentFragment();
      for (const r of rows) frag.appendChild(rowEl(r));
      if (!rows.length) {
        const empty = el("div", "empty");
        if (all > 0) {
          empty.appendChild(el("div", "", "No packs match \u201c" + st.query.trim() + "\u201d."));
          const clear = el("button", "", "Clear search");
          clear.type = "button";
          clear.addEventListener("click", () => setQuery(""));
          empty.appendChild(clear);
        } else if (st.tab === "installed") {
          empty.appendChild(el("div", "", "No packs installed yet."));
          empty.appendChild(el("div", "dim", "Install one from Repository, or use Import file."));
        } else if (st.repoState === "failed") {
          empty.appendChild(el("div", "", "Couldn't load the pack list."));
          const retry = el("button", "", "Try again");
          retry.type = "button";
          retry.addEventListener("click", loadRepo);
          empty.appendChild(retry);
        } else {
          empty.appendChild(el("div", "dim", "Loading the pack list…"));
        }
        frag.appendChild(empty);
      }
      list.replaceChildren(frag);
      $("import").disabled = st.importing || !st.loaded;
      setStatus(statusText(rows.length, all));
    }

    // The search box, its clear button, and the category filters (a click puts the category in
    // the search, as the overlay may not pass typing on to the window; a second click clears it).
    let chipsKey = "";
    function renderSearch() {
      if (q.value !== st.query) q.value = st.query;
      qClear.hidden = st.query === "";
      const cats = repo.topCategories(st.packs, 8);
      const key = JSON.stringify(cats);
      if (key !== chipsKey) {
        chipsKey = key;
        const frag = document.createDocumentFragment();
        for (const c of cats) {
          const b = el("button", "", c);
          b.type = "button";
          b.dataset.cat = c;
          b.addEventListener("click", () => setQuery(st.query.trim().toLowerCase() === c.toLowerCase() ? "" : c));
          frag.appendChild(b);
        }
        chips.replaceChildren(frag);
      }
      chips.hidden = cats.length === 0;
      const cur = st.query.trim().toLowerCase();
      for (const b of chips.children) {
        const on = b.dataset.cat.toLowerCase() === cur;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      }
      if (!sortRow.firstChild) {
        sortRow.appendChild(el("span", "lab", "Sort"));
        for (const o of repo.SORTS) {
          const b = el("button", "", o.label);
          b.type = "button";
          b.dataset.sort = o.id;
          b.setAttribute("role", "radio");
          b.addEventListener("click", () => setSort(o.id));
          sortRow.appendChild(b);
        }
      }
      for (const b of sortRow.querySelectorAll("button")) {
        const on = b.dataset.sort === st.sort;
        b.classList.toggle("on", on);
        b.setAttribute("aria-checked", on ? "true" : "false");
      }
    }

    function statusText(shown, all) {
      if (st.tab === "repo" && !st.packs.length) return "";
      const what = st.tab === "repo" ? (all === 1 ? "pack" : "packs") : "installed";
      return (shown === all ? String(all) : shown + " of " + all) + " " + what;
    }

    let lastStatus = null;
    function setStatus(text) {
      if (text === lastStatus || !sdk.window || typeof sdk.window.setStatus !== "function") return;
      lastStatus = text;
      sdk.window.setStatus(text);
    }

    function setQuery(v) {
      st.query = String(v || "").slice(0, 100);
      list.scrollTop = 0;
      render();
    }

    function setSort(id) {
      const s = repo.normalizeSort(id);
      if (s === st.sort) return;
      st.sort = s;
      list.scrollTop = 0;
      if (sdk.settings && typeof sdk.settings.set === "function") {
        const cur = typeof sdk.settings.get === "function" ? sdk.settings.get() : {};
        sdk.settings.set(Object.assign({}, cur, {sort: s}));
      }
      render();
    }

    // The saved sort; only the first settings event counts (later ones are this window's own saves).
    let settingsSeen = false;
    function loadSettings(s) {
      if (settingsSeen || !s || typeof s !== "object" || !("sort" in s)) return;
      settingsSeen = true;
      st.sort = repo.normalizeSort(s.sort);
      render();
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
    q.addEventListener("input", () => setQuery(q.value));
    q.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && st.query !== "") {
        e.preventDefault();
        setQuery("");
      }
    });
    qClear.addEventListener("click", () => {
      setQuery("");
      q.focus();
    });
    if (sdk.settings && typeof sdk.settings.get === "function") loadSettings(sdk.settings.get());
    if (typeof sdk.on === "function") sdk.on("settings", loadSettings);
    $("close").addEventListener("click", () => {
      if (sdk.window && typeof sdk.window.close === "function") sdk.window.close();
    });

    // ---- polling status.json (and installed.json every 10th poll) while the page is shown ----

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
    // A page in the hub keeps running while the hub is closed: poll every 3 s unless a pack is
    // downloading or being indexed (then every 0.5 s, for the progress).
    let idle = 0;
    function tick() {
      if (busy || document.hidden) return;
      if (!st.jobs.size && !(st.status && st.status.indexing) && idle++ % 6 !== 0) return;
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
