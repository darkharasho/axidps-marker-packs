// Marker Packs: the engine (tested with node with fake files, layer, clock and GW2 API).
// Turns the game, position, build and hotkey feeds into the world layer, marker triggers and
// the info bubble's text. It is the one writer of `state.json` and `status.json`, and it runs
// the indexer when another window asks for it in `inbox/`. It copies the theme art into the
// plugin's files at start and draws with the theme `themes.json` chooses.
// Loaded in a page it sets `markerEngine`; under node it is the module's export.
(function (root) {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const store = isNode ? require("./store.js") : root.markerStore;
  const filters = isNode ? require("./filters.js") : root.markerFilters;
  const behavior = isNode ? require("./behavior.js") : root.markerBehavior;
  const layers = isNode ? require("./layer.js") : root.markerLayer;
  const indexer = isNode ? require("./indexer.js") : root.markerIndexer;
  const themes = isNode ? require("./themes.js") : root.markerThemes;
  const {trlPoints} = isNode ? require("./trl.js") : root.markerTrl;

  const API = "https://api.guildwars2.com/v2/";
  const SAVE_MS = 2000;
  const CHECK_MS = 60 * 1000;
  const ACH_MS = 5 * 60 * 1000;
  const DAY = 86400000;
  const PACK_LOOK = Object.freeze({icons: "pack", trails: "pack"});
  const POINT_READS = 6;           // .trl files read at once for badges

  const RESET = {1: "until map change", 5: "until map change", 2: "resets daily", 3: "for good",
    4: "for a while", 6: "this instance", 7: "daily, this character", 101: "resets weekly"};
  const resetWords = (b) => RESET[b] || null;

  const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const truthy = (v) => {
    const s = str(v).toLowerCase();
    return s === "1" || s === "true";
  };
  function num(a, k, fallback) {
    const s = str(a && a[k]);
    const n = s === "" ? NaN : Number(s);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }
  function behaviorOf(a) {
    const n = Number(str(a && a.behavior));
    return str(a && a.behavior) !== "" && Number.isInteger(n) ? n : 0;
  }
  const isPos = (p) => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(Number.isFinite);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const warn = (what, e) => { if (typeof console === "object") console.warn("markers: " + what, e && e.message ? e.message : e); };

  class Engine {
    constructor({files, layer, gw2, now, show, key, probe, fetchBytes} = {}) {
      this.files = files;
      this.layer = layer;
      this.gw2 = gw2 || null;
      this.now = typeof now === "function" ? now : () => Date.now();
      this.show = typeof show === "function" ? show : () => {};
      this.key = key || "F";
      this.indexPack = indexer ? indexer.indexPack : null;
      this.probe = typeof probe === "function" ? probe : undefined;

      this.game = null;
      this.build = null;
      this.buildKey = "null";
      this.map = null;
      this.character = null;
      this.shard = null;
      this.mapEnteredAt = 0;
      this.player = null;             // the avatar's position, on map playerMap
      this.playerMap = null;

      this.state = null;              // {markers, race}, loaded on first use
      this.installed = null;          // pack ids, or null to read installed.json again
      this.choices = null;            // choices.json, or null to read it again
      this.theme = null;              // themes.json, normalized, or null to read it again
      this.artReady = false;          // the theme art is in the plugin's files; until then, pack images
      this.spots = new Map();         // .trl path -> its badge spots (at most BADGE.maxPerTrail), on map pointsMap
      this.pointsMap = null;
      this.pointsBusy = new Set();    // .trl paths being read now
      this.pointsFailed = new Set();  // .trl paths that failed to read on map pointsMap (not tried again there)
      this.metas = new Map();         // pack -> meta.json (or null)
      this.cats = new Map();          // pack -> cats.json array
      this.catByPath = new Map();     // pack -> Map(path -> cat)
      this.entries = [];              // what buildLayer gets, for map entriesMap
      this.entriesMap = null;
      this.recs = new Map();          // g -> {rec, pack}
      this.cares = {build: false, mount: false, race: false, ach: false};

      this.ids = new Map();           // layer id -> g
      this.byG = new Map();           // g -> [layer id]
      this.hidden = new Set();        // layer ids hidden now
      this.cands = [];                // icons with a behavior or info text, of map candsMap
      this.candsMap = null;
      this.total = 0;                 // markers and trails drawn, badges not counted
      this.badges = new Set();        // layer ids of travel badges
      this.dropped = 0;
      this.hostDropped = 0;
      this.setFailed = false;         // the last layer.set failed for a passing reason; retry at retryAt
      this.retryN = 0;
      this.retryAt = 0;
      this.inside = new Set();        // auto-trigger markers the player is inside the range of
      this.target = null;
      this.bubbleKey = "null";

      this.saveAt = null;
      this.checkAt = 0;
      this.statusKey = null;
      this.indexing = null;
      this.queued = new Set();        // packs with an indexing job queued or running
      this.healed = new Set();        // packs found without an index and queued again this session
      this.loadFailed = false;        // a file read failed (not "not found"): load again at loadRetryAt
      this.loadRetryAt = 0;
      this.achievements = null;
      this.achAt = -Infinity;

      this.chain = Promise.resolve(); // loads and rebuilds, one at a time
      this.bg = Promise.resolve();    // GW2 API requests
      this.ix = Promise.resolve();    // indexing jobs
      this.pts = Promise.resolve();   // trail point reads for badges
      this.art = this.copyArt(fetchBytes);
    }

    // Copies the shipped theme art into the plugin's files (world textures must come from there),
    // then draws again with it. Without it every marker keeps the pack's image.
    copyArt(fetchBytes) {
      if (typeof fetchBytes !== "function" || !themes) return Promise.resolve();
      return themes.ensureFiles(this.files, fetchBytes).then((ok) => {
        if (!ok) { warn("theme art", "couldn't be copied; pack images are used"); return; }
        this.artReady = true;
        if (this.map !== null) return this.serial(() => this.rebuild());
      }).catch((e) => warn("theme art", e));
    }

    // Runs fn after the loads and rebuilds before it.
    serial(fn) {
      const p = this.chain.then(() => fn());
      this.chain = p.catch((e) => warn("rebuild failed", e));
      return p;
    }

    // Resolves once nothing is queued or running (for tests).
    async idle() {
      for (;;) {
        const c = this.chain, b = this.bg, x = this.ix, t = this.pts;
        await Promise.all([c, b, x, t, this.art]);
        if (c === this.chain && b === this.bg && x === this.ix && t === this.pts) return;
      }
    }

    layerIds() {
      return this.ids;
    }

    // ---- feeds ----

    onGame(g) {
      if (!isObj(g)) return Promise.resolve();
      const prevMount = this.game ? this.game.mount : undefined;
      this.game = g;
      const map = Number.isInteger(g.map) && g.map > 0 ? g.map : null;
      if (map === null) return Promise.resolve();
      const ch = typeof g.character === "string" && g.character !== "" ? g.character : null;
      const shard = g.shard !== undefined && g.shard !== null ? g.shard : null;
      if (map !== this.map || (ch !== null && ch !== this.character) || (shard !== null && shard !== this.shard)) {
        this.map = map;
        if (ch !== null) this.character = ch;
        if (shard !== null) this.shard = shard;
        this.mapEnteredAt = this.now();
        // Until the new map's markers are loaded, nothing of the old map's may trigger or show text.
        this.cands = [];
        this.candsMap = null;
        this.target = null;
        this.inside.clear();
        if (this.playerMap !== map) { this.player = null; this.playerMap = null; }
        this.setBubble(null);
        return this.serial(() => this.load(true));
      }
      if (g.mount !== prevMount && this.cares.mount) return this.serial(() => this.rebuild());
      return Promise.resolve();
    }

    onBuild(b) {
      // A loading screen sends null; keep the last build rather than show everything meanwhile.
      if (!isObj(b)) return Promise.resolve();
      this.build = b;
      const specs = Array.isArray(b.specializations) ? b.specializations.map((s) => (s && s.id != null ? s.id : null)) : null;
      const key = JSON.stringify([b.profession || null, specs]);
      if (key === this.buildKey) return Promise.resolve();
      this.buildKey = key;
      if (!this.cares.build || this.map === null) return Promise.resolve();
      return this.serial(() => this.rebuild());
    }

    onPosition(p) {
      if (!p || !p.avatar || !isPos(p.avatar.pos)) return;
      this.player = p.avatar.pos.slice(0, 3);
      this.playerMap = p.map != null ? p.map : this.map;
      if (this.playerMap !== this.map) {
        this.target = null;
        this.setBubble(null);
        return;
      }
      this.scan();
      this.updateBubble();
    }

    onHotkey(h) {
      const id = typeof h === "string" ? h : h && h.id;
      if (id !== "interact" || !this.target) return;
      this.fire(this.target, this.now());
      this.scan();
      this.updateBubble();
    }

    // Call about every 500 ms.
    async tick() {
      const now = this.now();
      for (const m of await store.takeInbox(this.files)) await this.handle(m);
      if (this.loadFailed && this.map !== null && now >= this.loadRetryAt) {
        this.loadFailed = false;
        await this.serial(() => this.load(false));
      }
      if (this.setFailed && this.map !== null && now >= this.retryAt) await this.serial(() => this.rebuild());
      if (this.map !== null && now >= this.checkAt) {
        this.checkAt = now + CHECK_MS;
        this.recheck(now);
      }
      if (this.saveAt !== null && now >= this.saveAt) {
        this.saveAt = null;
        try { await store.writeJson(this.files, "state.json", this.state); } catch (e) { warn("couldn't save state", e); this.saveAt = now + SAVE_MS; }
      }
      await this.writeStatus(now);
    }

    // ---- inbox ----

    async handle(m) {
      if (!isObj(m)) return;
      const pack = typeof m.pack === "string" && m.pack !== "" ? m.pack : null;
      if (m.type === "choices") {
        this.choices = null;
        if (this.map !== null) await this.serial(() => this.rebuild());
      } else if (m.type === "themes") {
        this.theme = null;
        if (this.map !== null) await this.serial(() => this.rebuild());
      } else if (m.type === "removed" && pack) {
        let ok = true;
        try { await this.ensureState(); } catch (e) { ok = false; warn("couldn't read state", e); }
        if (ok) {
          const pre = pack + ":";
          let gone = false;
          for (const g of Object.keys(this.state.markers)) {
            if (g.startsWith(pre)) { delete this.state.markers[g]; gone = true; }
          }
          if (gone) this.dirty(this.now());
        }
        this.forget(pack);
        if (this.map !== null) await this.serial(() => this.load(false));
      } else if (m.type === "reindex" && pack) {
        // a job queued but not started yet will read the latest archive anyway
        if (this.queued.has(pack) && !(this.indexing && this.indexing.pack === pack)) return;
        this.reindex(pack);
      }
    }

    reindex(pack) {
      this.queued.add(pack);
      const job = async () => {
        if (typeof this.indexPack !== "function") { this.queued.delete(pack); return; }
        this.indexing = {pack, done: 0, total: 0};
        try {
          await this.indexPack(this.files, pack, {probe: this.probe, onProgress: (p) => {
            this.indexing = {pack, done: p && p.done || 0, total: p && p.total || 0};
          }});
        } catch (e) {
          warn("indexing " + pack + " failed", e);
        }
        this.indexing = null;
        this.queued.delete(pack);
        this.forget(pack);
        if (this.map !== null) await this.serial(() => this.load(false));
      };
      this.ix = this.ix.then(job).catch((e) => warn("indexing failed", e));
    }

    forget(pack) {
      this.installed = null;
      // a reindexed or removed pack's trail files may have changed
      this.spots = new Map();
      this.pointsFailed = new Set();
      this.metas.delete(pack);
      this.cats.delete(pack);
      this.catByPath.delete(pack);
    }

    // ---- loading ----

    // These throw if a file can't be read (anything but "not found"), leaving what they load
    // unset, so it is read again later rather than taken as empty and saved over the real file.
    async ensureState() {
      if (this.state) return;
      const s = await store.readJson(this.files, "state.json", null);
      this.state = {
        markers: isObj(s) && isObj(s.markers) ? s.markers : {},
        race: isObj(s) && isObj(s.race) ? s.race : {},
      };
    }

    async ensurePacks() {
      if (this.installed === null) {
        const inst = await store.readJson(this.files, "installed.json", null);
        this.installed = isObj(inst) && isObj(inst.packs) ? Object.keys(inst.packs).sort() : [];
      }
      for (const pack of this.installed) {
        if (!this.metas.has(pack)) {
          const meta = await store.readJson(this.files, "index/" + pack + "/meta.json", null);
          const ok = isObj(meta) && isObj(meta.maps);
          this.metas.set(pack, ok ? meta : null);
          // No index (its indexing was cut short) or an older format: index it again, once a
          // session, unless that is already queued. An older index is used until then.
          const current = ok && meta.format === (indexer ? indexer.FORMAT : 2);
          if (!current && !this.queued.has(pack) && !this.healed.has(pack)) {
            this.healed.add(pack);
            this.reindex(pack);
          }
        }
      }
    }

    async catsOf(pack) {
      if (!this.cats.has(pack)) {
        const c = await store.readJson(this.files, "index/" + pack + "/cats.json", []);
        const list = Array.isArray(c) ? c.filter(isObj) : [];
        this.cats.set(pack, list);
        this.catByPath.set(pack, new Map(list.map((x) => [x.path, x])));
      }
      return this.cats.get(pack);
    }

    async ensureChoices() {
      if (this.choices !== null) return;
      const c = await store.readJson(this.files, "choices.json", {});
      this.choices = {};
      if (isObj(c)) for (const k of Object.keys(c)) if (typeof c[k] === "boolean") this.choices[k] = c[k];
    }

    // Resolves to the chosen look (themes.json, normalized), read once until a `themes` message.
    async ensureTheme() {
      if (this.theme === null) {
        this.theme = themes ? themes.normalize(await store.readJson(this.files, "themes.json", {})) : PACK_LOOK;
      }
      return this.theme;
    }

    // The badge spots cache, emptied when the map changes.
    spotsFor(map) {
      if (this.pointsMap !== map) {
        this.spots = new Map();
        this.pointsFailed = new Set();
        this.pointsMap = map;
      }
      return this.spots;
    }

    // Reads, off the drawing path, the drawn trails that get badges (those with a travel mode `m`)
    // and aren't cached yet, six at a time, stopping if the map changes. Only their badge spots
    // are kept (at most BADGE.maxPerTrail each); a trail's points are dropped once walked. When
    // any arrive and the map and a themed trail look still hold, draws once more. A file that
    // isn't there gets no badges; one that fails otherwise isn't tried again on this map, so the
    // follow-up draw never starts another round.
    loadPoints(map, recs) {
      const want = [];
      const seen = new Set();
      for (const t of recs) {
        if (typeof t.m !== "string" || t.m === "" || typeof t.f !== "string" || seen.has(t.f)) continue;
        seen.add(t.f);
        if (this.spots.has(t.f) || this.pointsBusy.has(t.f) || this.pointsFailed.has(t.f)) continue;
        want.push(t.f);
      }
      if (!want.length) return;
      for (const f of want) this.pointsBusy.add(f);
      const job = async () => {
        let added = 0;
        let next = 0;
        const worker = async () => {
          while (next < want.length && this.map === map) {
            const f = want[next++];
            let pts = null;
            try {
              pts = layers.badgeSpots(trlPoints(await this.files.read(f)), themes ? themes.BADGE.maxPerTrail : 0);
            } catch (err) {
              if (store.isNotFound(err)) pts = [];
              else warn("couldn't read " + f, err);
            }
            this.pointsBusy.delete(f);
            if (this.pointsMap !== map) continue;
            if (pts === null) this.pointsFailed.add(f);
            else { this.spots.set(f, pts); if (pts.length) added++; }
          }
        };
        await Promise.all(Array.from({length: Math.min(POINT_READS, want.length)}, worker));
        for (const f of want) this.pointsBusy.delete(f); // the ones skipped after a map change
        if (added && this.map === map && this.theme && this.look(this.theme).trails !== "pack") {
          await this.serial(() => this.rebuild());
        }
      };
      this.pts = this.pts.then(job).catch((e) => warn("trail points", e));
    }

    // What is drawn: the chosen look once the art is copied, else the pack's own images.
    look(theme) {
      return this.artReady && theme ? theme : PACK_LOOK;
    }

    // Reads the current map's markers of every installed pack, then rebuilds. `fresh`: the player
    // just arrived, so markers they stand in are triggered again.
    async load(fresh) {
      try {
        await this.loadNow(fresh);
      } catch (e) {
        warn("couldn't read the markers", e);
        this.loadFailed = true;
        this.loadRetryAt = this.now() + SAVE_MS;
      }
    }

    async loadNow(fresh) {
      const map = this.map;
      await this.ensureState();
      await this.ensurePacks();
      const entries = [];
      for (const pack of this.installed) {
        const meta = this.metas.get(pack);
        const m = meta && meta.maps[map];
        if (!isObj(m)) continue;
        const parts = Number.isInteger(m.parts) && m.parts > 0 ? m.parts : 1;
        const pois = [];
        const trails = [];
        for (let i = 0; i < parts; i++) {
          const name = i === 0 ? "m" + map + ".json" : "m" + map + "." + i + ".json";
          const d = await store.readJson(this.files, "index/" + pack + "/" + name, null);
          if (!isObj(d)) continue;
          if (Array.isArray(d.pois)) for (const r of d.pois) if (isObj(r)) pois.push(r);
          if (Array.isArray(d.trails)) for (const r of d.trails) if (isObj(r)) trails.push(r);
        }
        entries.push({pack, pois, trails, cats: await this.catsOf(pack)});
      }
      if (map !== this.map) return; // the player moved on; the next load is queued

      this.entries = entries;
      this.entriesMap = map;
      this.recs = new Map();
      const attrs = {};
      const cares = {build: false, mount: false, race: false, ach: false};
      for (const e of entries) {
        for (const r of e.pois.concat(e.trails)) {
          const a = isObj(r.a) ? r.a : {};
          this.recs.set(r.g, {rec: r, pack: e.pack});
          attrs[r.g] = a;
          if (has(a, "profession") || has(a, "specialization")) cares.build = true;
          if (has(a, "mount")) cares.mount = true;
          if (has(a, "race")) cares.race = true;
          if (has(a, "achievementid")) cares.ach = true;
        }
      }
      this.cares = cares;

      const now = this.now();
      const before = Object.keys(this.state.markers).length;
      this.state.markers = behavior.prune(this.state.markers, attrs, this.behaviorCtx(now));
      if (Object.keys(this.state.markers).length !== before) this.dirty(now);

      if (fresh) this.inside.clear();
      await this.rebuild();
      if (fresh) this.refreshAccount();
    }

    behaviorCtx(now) {
      return {now, mapEnteredAt: this.mapEnteredAt, shard: this.shard, character: this.character};
    }

    filterCtx(now) {
      const race = this.character && this.state && has(this.state.race, this.character) ? this.state.race[this.character] : null;
      return filters.makeContext({build: this.build, game: this.game, race, achievements: this.achievements, now});
    }

    offSet(entries) {
      const off = new Set();
      for (const e of entries) {
        for (const c of e.cats) {
          const k = e.pack + ":" + c.path;
          const ch = has(this.choices, k) ? this.choices[k] : undefined;
          if (ch === false || (ch === undefined && c.defaultOn === false)) off.add(k);
        }
      }
      return off;
    }

    async rebuild() {
      if (this.map === null) return;
      let chosen;
      try {
        await this.ensureState();
        await this.ensureChoices();
        chosen = await this.ensureTheme();
      } catch (e) {
        warn("couldn't read state, choices or themes", e);
        this.loadFailed = true;
        this.loadRetryAt = this.now() + SAVE_MS;
        return;
      }
      // The loaded entries are another map's while this map's load is still queued: draw nothing yet.
      const map = this.map;
      const entries = this.entriesMap === map ? this.entries : [];
      // Badges use the spots read so far; the rest are read after this draw (loadPoints).
      const theme = this.look(chosen);
      const spots = this.spotsFor(map);
      const now = this.now();
      const res = layers.buildLayer({
        map, entries, off: this.offSet(entries), state: this.state.markers,
        ctx: {filter: this.filterCtx(now), behavior: this.behaviorCtx(now)}, player: this.here(),
        theme, spots,
      });
      const p = res.payload;
      this.ids = res.ids;
      this.byG = new Map();
      this.hidden = new Set();
      this.cands = [];
      this.candsMap = map;
      for (const [id, g] of res.ids) {
        if (!this.byG.has(g)) this.byG.set(g, []);
        this.byG.get(g).push(id);
      }
      for (const it of p.icons.concat(p.trails)) if (it.hidden) this.hidden.add(it.id);
      for (const icon of p.icons) {
        const g = res.ids.get(icon.id);
        const r = this.recs.get(g);
        if (!r || !isPos(r.rec.p)) continue;
        const a = isObj(r.rec.a) ? r.rec.a : {};
        const b = behaviorOf(a);
        const info = str(a.info) !== "" || str(a["tip-name"]) !== "" || str(a["tip-description"]) !== "";
        if (b === 0 && !info) continue;
        this.cands.push({id: icon.id, g, pack: r.pack, rec: r.rec, a, b, info,
          auto: truthy(a.autotrigger), inv: truthy(a.invertbehavior), trig: num(a, "triggerrange", 2), infoR: num(a, "inforange", 2)});
      }
      this.badges = res.badges || new Set();
      this.total = p.icons.length + p.trails.length - this.badges.size;
      this.dropped = res.dropped;
      this.setFailed = false;
      try {
        const r = await this.layer.set(p);
        this.hostDropped = r && Number.isFinite(r.dropped) ? r.dropped : 0;
        this.retryN = 0;
      } catch (e) {
        warn("layer.set failed", e);
        // "busy" and "failed" pass; anything else (no layers, not enabled, too many layers, bad icon...)
        // won't change by trying again, so wait for the next map change, choices change or reindex.
        const msg = e && e.message;
        if (msg === "busy" || msg === "failed") {
          this.setFailed = true;
          this.retryAt = this.now() + Math.min(30000, Math.pow(2, this.retryN) * 500);
          this.retryN++;
        }
      }
      this.scan();
      this.updateBubble();
      if (theme.trails !== "pack") {
        const drawn = [];
        for (const t of p.trails) {
          const r = this.recs.get(res.ids.get(t.id));
          if (r) drawn.push(r.rec);
        }
        this.loadPoints(map, drawn);
      }
    }

    // ---- GW2 API ----

    refreshAccount() {
      this.bg = this.bg.then(() => this.fetchAccount()).catch((e) => warn("GW2 API failed", e));
    }

    async getJson(path, token) {
      const r = await this.gw2.fetch(API + path + "?access_token=" + encodeURIComponent(token));
      if (!r || r.ok === false) throw new Error("HTTP " + (r && r.status));
      return r.json();
    }

    async fetchAccount() {
      if (!this.gw2 || typeof this.gw2.token !== "function") return;
      const ch = this.character;
      const needAch = this.now() - this.achAt >= ACH_MS;
      const needRace = ch !== null && !has(this.state.race, ch);
      if (!needAch && !needRace) return;
      let t;
      try { t = await this.gw2.token(); } catch (_) { return; }
      if (!t || !t.token) return;
      const perms = Array.isArray(t.permissions) ? t.permissions : [];
      let changed = false;
      if (needAch && perms.includes("progression")) {
        this.achAt = this.now();
        try {
          const list = await this.getJson("account/achievements", t.token);
          if (Array.isArray(list)) {
            const m = new Map();
            for (const e of list) {
              if (!e || !Number.isInteger(e.id)) continue;
              m.set(e.id, {done: e.done === true, bits: new Set(Array.isArray(e.bits) ? e.bits : [])});
            }
            this.achievements = m;
            if (this.cares.ach) changed = true;
          }
        } catch (e) { warn("achievements", e); }
      }
      if (needRace && perms.includes("characters")) {
        try {
          const c = await this.getJson("characters/" + encodeURIComponent(ch) + "/core", t.token);
          if (c && typeof c.race === "string" && c.race !== "") {
            this.state.race[ch] = c.race.toLowerCase();
            this.dirty(this.now());
            if (this.cares.race && ch === this.character) changed = true;
          }
        } catch (e) { warn("character race", e); }
      }
      if (changed && this.map !== null) await this.serial(() => this.rebuild());
    }

    // ---- triggers ----

    // Triggers auto-trigger markers the player just walked into, and picks the interact target:
    // the nearest shown marker with a behavior whose trigger range the player is in.
    // The player's position if it is on the map whose markers are loaded, else null.
    here() {
      return this.player && this.map !== null && this.playerMap === this.map ? this.player : null;
    }

    // The trigger candidates, if they belong to the current map.
    candidates() {
      return this.map !== null && this.candsMap === this.map ? this.cands : [];
    }

    scan() {
      const pl = this.here();
      this.target = null;
      if (!pl) return;
      const now = this.now();
      const inside = new Set();
      let best = Infinity;
      for (const c of this.candidates()) {
        if (c.b === 0) continue;
        const d = dist(c.rec.p, pl);
        if (d > c.trig) continue;
        if (c.auto) {
          inside.add(c.g);
          if (!this.inside.has(c.g) && this.triggerable(c)) this.fire(c, now);
        } else if (this.triggerable(c) && d < best) {
          best = d;
          this.target = c;
        }
      }
      this.inside = inside;
    }

    // A shown marker, or an inverted one: those stay hidden until they are triggered.
    triggerable(c) {
      return c.inv || !this.hidden.has(c.id);
    }

    targetFor(pl) {
      let best = Infinity;
      let t = null;
      for (const c of this.candidates()) {
        if (c.b === 0 || c.auto || !this.triggerable(c)) continue;
        const d = dist(c.rec.p, pl);
        if (d <= c.trig && d < best) { best = d; t = c; }
      }
      return t;
    }

    fire(c, now) {
      const rec = behavior.trigger(c.a, {now, shard: this.shard, character: this.character});
      if (!rec) return;
      this.state.markers[c.g] = rec;
      this.dirty(now);
      const hide = [];
      const show = [];
      this.apply(c.g, c.a, now, hide, show);
      this.flush(hide, show);
    }

    // Puts the hide/show of marker g in the lists if its state says it should change.
    apply(g, a, now, hide, show) {
      const h = behavior.isHidden(a, this.state.markers[g], this.behaviorCtx(now));
      for (const id of this.byG.get(g) || []) {
        if (h && !this.hidden.has(id)) { this.hidden.add(id); hide.push(id); }
        else if (!h && this.hidden.has(id)) { this.hidden.delete(id); show.push(id); }
      }
    }

    flush(hide, show) {
      if (hide.length) this.layer.hide(hide);
      if (show.length) this.layer.show(show);
    }

    // Once a minute: markers whose reset passed come back (and inverted ones go).
    recheck(now) {
      const hide = [];
      const show = [];
      for (const g of this.byG.keys()) {
        const r = this.recs.get(g);
        const a = r && isObj(r.rec.a) ? r.rec.a : {};
        if (behaviorOf(a) !== 0) this.apply(g, a, now, hide, show);
      }
      this.flush(hide, show);
      if (hide.length || show.length) {
        this.scan();
        this.updateBubble();
      }
    }

    dirty(now) {
      this.saveAt = now + SAVE_MS;
    }

    // ---- bubble ----

    hint(b) {
      const w = resetWords(b);
      return "[" + this.key + "] mark done" + (w ? " · " + w : "");
    }

    catName(pack, path) {
      const m = this.catByPath.get(pack);
      const c = m && m.get(path);
      if (c && str(c.display) !== "") return str(c.display);
      return typeof path === "string" ? path.split(".").pop() : "";
    }

    // The nearest shown marker with text whose info range the player is in, else the target.
    bubbleFor(player) {
      if (!isPos(player) || this.map === null) return null;
      let info = null;
      let best = Infinity;
      for (const c of this.candidates()) {
        if (!c.info || this.hidden.has(c.id)) continue;
        const d = dist(c.rec.p, player);
        if (d <= c.infoR && d < best) { best = d; info = c; }
      }
      const target = this.targetFor(player);
      const m = info || target;
      if (!m) return null;
      return {
        title: str(m.a["tip-name"]) || this.catName(m.pack, m.rec.c),
        text: str(m.a.info) || str(m.a["tip-description"]),
        hint: target && target.g === m.g ? this.hint(target.b) : null,
      };
    }

    updateBubble() {
      const pl = this.here();
      this.setBubble(pl ? this.bubbleFor(pl) : null);
    }

    setBubble(b) {
      const key = JSON.stringify(b);
      if (key === this.bubbleKey) return;
      this.bubbleKey = key;
      try { this.show(b); } catch (e) { warn("show failed", e); }
    }

    // ---- status ----

    // Hidden markers and trails; hidden badges don't count.
    hiddenMarkers() {
      let n = 0;
      for (const id of this.hidden) if (!this.badges.has(id)) n++;
      return n;
    }

    async writeStatus(now) {
      try { await this.ensureState(); } catch (_) { return; /* tried again next tick */ }
      try { await this.ensurePacks(); } catch (_) { /* keep the last */ }
      const today = Math.floor(now / DAY) * DAY;
      let doneToday = 0;
      for (const g of Object.keys(this.state.markers)) {
        const r = this.state.markers[g];
        if (r && Number.isFinite(r.t) && r.t >= today) doneToday++;
      }
      const packs = {};
      for (const pack of this.installed || []) {
        const meta = this.metas.get(pack);
        const maps = {};
        if (meta) {
          for (const k of Object.keys(meta.maps)) {
            const m = meta.maps[k];
            if (isObj(m)) maps[k] = {icons: m.icons || 0, trails: m.trails || 0};
          }
        }
        // `built` (meta.json's) changes with every index, so a window knows to reload the pack.
        packs[pack] = {maps, built: meta && Number.isFinite(meta.built) ? meta.built : null};
      }
      const status = {
        map: this.map,
        shown: this.total - this.hiddenMarkers(),
        dropped: this.dropped + this.hostDropped,
        doneToday,
        indexing: this.indexing ? Object.assign({}, this.indexing) : null,
        packs,
      };
      const key = JSON.stringify(status);
      if (key === this.statusKey) return;
      try {
        await store.writeStatus(this.files, status);
        this.statusKey = key;
      } catch (e) { warn("couldn't write status", e); }
    }
  }

  const api = {Engine, resetWords};
  if (isNode) module.exports = api;
  else root.markerEngine = api;
})(typeof window === "object" ? window : this);
