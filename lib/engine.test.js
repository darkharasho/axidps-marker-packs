const test = require("node:test");
const assert = require("node:assert");
const {Engine, resetWords} = require("./engine.js");
const store = require("./store.js");

// In-memory stand-in for axidps.files: paths map to strings.
function fakeFiles(init) {
  const data = new Map(Object.entries(init || {}).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const writes = [];
  return {
    data, writes,
    async read(path) {
      if (!data.has(path)) throw new Error("not found");
      return data.get(path);
    },
    async write(path, v) {
      data.set(path, v);
      writes.push(path);
      return true;
    },
    async remove(path) {
      for (const k of [...data.keys()]) if (k === path || k.startsWith(path + "/")) data.delete(k);
      return true;
    },
    async list(dir) {
      const pre = dir === "" ? "" : dir.replace(/\/$/, "") + "/";
      const seen = new Map();
      for (const k of data.keys()) {
        if (!k.startsWith(pre)) continue;
        const rest = k.slice(pre.length).split("/");
        if (!seen.has(rest[0])) seen.set(rest[0], {name: rest[0], size: 0, dir: rest.length > 1, modified: 0});
      }
      if (!seen.size) throw new Error("not found");
      return [...seen.values()];
    },
    json(path) {
      return data.has(path) ? JSON.parse(data.get(path)) : undefined;
    },
  };
}

function fakeLayer() {
  const calls = [];
  return {
    calls,
    sets: () => calls.filter((c) => c[0] === "set").map((c) => c[1]),
    hides: () => calls.filter((c) => c[0] === "hide").map((c) => c[1]),
    shows: () => calls.filter((c) => c[0] === "show").map((c) => c[1]),
    async set(p) {
      calls.push(["set", p]);
      return {icons: (p.icons || []).length, trails: (p.trails || []).length, points: 0, dropped: 0, missing: []};
    },
    hide(ids) { calls.push(["hide", ids]); },
    show(ids) { calls.push(["show", ids]); },
    clear() { calls.push(["clear"]); },
  };
}

const T0 = Date.parse("2026-06-01T12:00:00Z");
const cats = [
  {path: "a", display: "Chests", parent: null, defaultOn: true, separator: false, hidden: false, children: []},
  {path: "b", display: "Nodes", parent: null, defaultOn: true, separator: false, hidden: false, children: []},
];
const poi = (g, c, p, a) => ({g: "p:" + g, c, p, a: a || {}});

// One installed pack "p" with the given POIs on map 15.
function setup({pois = [], trails = [], extra = {}, gw2, parts, fetchBytes} = {}) {
  const init = {
    "installed.json": {packs: {p: {name: "P", version: "1", source: "x", installedAt: 1}}},
    "index/p/meta.json": {built: 1, format: 2, maps: {15: {icons: pois.length, trails: trails.length, parts: parts ? parts.length : 1}}},
    "index/p/cats.json": cats,
    ...extra,
  };
  if (parts) parts.forEach((pt, i) => { init[i === 0 ? "index/p/m15.json" : "index/p/m15." + i + ".json"] = pt; });
  else init["index/p/m15.json"] = {pois, trails};
  const files = fakeFiles(init);
  const layer = fakeLayer();
  const clock = {t: T0};
  const shown = [];
  const fetched = [];
  const g = gw2 || {token: async () => ({token: null, error: "no key"}), fetch: async (u) => { fetched.push(u); throw new Error("no"); }};
  if (!g.fetched) g.fetched = fetched;
  const engine = new Engine({files, layer, gw2: g, now: () => clock.t, show: (b) => shown.push(b), fetchBytes});
  return {files, layer, clock, shown, engine, gw2: g};
}

const game = (o) => Object.assign({map: 15, in_world: true, character: "Ann", shard: 7, mount: 0}, o);
const pos = (p, map = 15) => ({map, avatar: {pos: p, front: [1, 0, 0]}, camera: {pos: p, front: [1, 0, 0], fov: 1}});
const idOf = (set, g, ids) => set.icons.find((i) => ids.get(i.id) === g).id;

test("map_change_sets_layer", async () => {
  const s = setup({parts: [
    {pois: [poi("1", "a", [1, 2, 3])], trails: []},
    {pois: [poi("2", "b", [4, 5, 6])], trails: [{g: "p:t", c: "a", f: "packs/p.taco/t.trl", a: {traildata: "packs/p.taco/t.trl"}}]},
  ]});
  await s.engine.onGame(game());
  let sets = s.layer.sets();
  assert.strictEqual(sets.length, 1);
  assert.strictEqual(sets[0].map, 15);
  assert.strictEqual(sets[0].icons.length, 2);
  assert.strictEqual(sets[0].trails.length, 1);
  // The same map again (combat, typing...) doesn't set it again.
  await s.engine.onGame(game({combat: true}));
  assert.strictEqual(s.layer.sets().length, 1);
  // Another map: set again, for that map; nothing is indexed there.
  await s.engine.onGame(game({map: 50}));
  sets = s.layer.sets();
  assert.strictEqual(sets.length, 2);
  assert.strictEqual(sets[1].map, 50);
  assert.strictEqual(sets[1].icons.length, 0);
  // Another shard of the same map reloads it.
  await s.engine.onGame(game({map: 50, shard: 8}));
  assert.strictEqual(s.layer.sets().length, 3);
  // No map yet: nothing.
  const t = setup();
  await t.engine.onGame(game({map: null}));
  assert.strictEqual(t.layer.sets().length, 0);
});

test("map_change_without_installed_packs_sets_empty_layer", async () => {
  const files = fakeFiles({});
  const layer = fakeLayer();
  const e = new Engine({files, layer, gw2: null, now: () => T0, show: () => {}});
  await e.onGame(game());
  assert.deepStrictEqual(layer.sets(), [{map: 15, icons: [], trails: []}]);
});

test("auto_trigger_hides_and_persists", async () => {
  const s = setup({pois: [poi("c", "a", [0, 0, 0], {behavior: "2", autotrigger: "1", triggerrange: "3"})]});
  await s.engine.onGame(game());
  const id = s.layer.sets()[0].icons[0].id;
  s.engine.onPosition(pos([10, 0, 0]));
  assert.deepStrictEqual(s.layer.hides(), []);
  s.clock.t += 100;
  s.engine.onPosition(pos([2, 0, 0]));
  assert.deepStrictEqual(s.layer.hides(), [[id]]);
  s.engine.onPosition(pos([1, 0, 0]));
  s.engine.onPosition(pos([0.5, 0, 0]));
  assert.strictEqual(s.layer.hides().length, 1);
  // Debounced: not written at once, written 2 s after the trigger.
  await s.engine.tick();
  assert.strictEqual(s.files.json("state.json"), undefined);
  s.clock.t += 1500;
  await s.engine.tick();
  assert.strictEqual(s.files.json("state.json"), undefined);
  s.clock.t += 600;
  await s.engine.tick();
  const st = s.files.json("state.json");
  assert.deepStrictEqual(st.markers["p:c"], {t: T0 + 100, shard: 7, char: "Ann"});
  // A reload keeps it hidden.
  const again = new Engine({files: s.files, layer: fakeLayer(), gw2: null, now: () => s.clock.t, show: () => {}});
  const l2 = again.layer;
  await again.onGame(game());
  assert.strictEqual(l2.sets()[0].icons[0].hidden, true);
});

test("interact_hotkey_triggers_target", async () => {
  const s = setup({pois: [
    poi("near", "a", [0, 0, 0], {behavior: "3"}),
    poi("far", "a", [1.5, 0, 0], {behavior: "3"}),
  ]});
  await s.engine.onGame(game());
  const set = s.layer.sets()[0];
  const ids = s.engine.layerIds();
  // Out of range: the hotkey does nothing.
  s.engine.onPosition(pos([50, 0, 0]));
  s.engine.onHotkey("interact");
  assert.deepStrictEqual(s.layer.hides(), []);
  // In range of both: the nearest is the target; other hotkeys don't trigger.
  s.engine.onPosition(pos([0.2, 0, 0]));
  assert.deepStrictEqual(s.layer.hides(), []);
  s.engine.onHotkey("other");
  assert.deepStrictEqual(s.layer.hides(), []);
  s.engine.onHotkey("interact");
  assert.deepStrictEqual(s.layer.hides(), [[idOf(set, "p:near", ids)]]);
  // The next one becomes the target.
  s.engine.onHotkey("interact");
  assert.deepStrictEqual(s.layer.hides()[1], [idOf(set, "p:far", ids)]);
  s.engine.onHotkey("interact");
  assert.strictEqual(s.layer.hides().length, 2);
});

test("inbox_choices_rebuilds", async () => {
  const s = setup({pois: [poi("1", "a", [0, 0, 0]), poi("2", "b", [1, 0, 0])]});
  await s.engine.onGame(game());
  assert.strictEqual(s.layer.sets()[0].icons.length, 2);
  await s.files.write("choices.json", JSON.stringify({"p:a": false}));
  await store.postInbox(s.files, {type: "choices"});
  await s.engine.tick();
  const sets = s.layer.sets();
  assert.strictEqual(sets.length, 2);
  assert.strictEqual(sets[1].icons.length, 1);
  assert.strictEqual(s.engine.layerIds().get(sets[1].icons[0].id), "p:2");
  // The inbox is emptied.
  assert.deepStrictEqual(await store.takeInbox(s.files), []);
});

test("default_off_categories_and_choices_override", async () => {
  const offCats = [cats[0], Object.assign({}, cats[1], {defaultOn: false})];
  const s = setup({pois: [poi("1", "a", [0, 0, 0]), poi("2", "b", [1, 0, 0])], extra: {"index/p/cats.json": offCats}});
  await s.engine.onGame(game());
  assert.strictEqual(s.layer.sets()[0].icons.length, 1);
  await s.files.write("choices.json", JSON.stringify({"p:b": true}));
  await store.postInbox(s.files, {type: "choices"});
  await s.engine.tick();
  assert.strictEqual(s.layer.sets()[1].icons.length, 2);
});

test("no_token_means_filters_off", async () => {
  const pois = [
    poi("ach", "a", [0, 0, 0], {achievementid: "5"}),
    poi("race", "a", [1, 0, 0], {race: "norn"}),
  ];
  const s = setup({pois});
  await s.engine.onGame(game());
  await s.engine.idle();
  const sets = s.layer.sets();
  assert.strictEqual(sets[sets.length - 1].icons.length, 2);
  assert.deepStrictEqual(s.gw2.fetched, []);

  // With a token, the done achievement and the other race filter them out.
  const fetched = [];
  const gw2 = {
    fetched,
    token: async () => ({token: "tok", permissions: ["progression", "characters"]}),
    fetch: async (u) => {
      fetched.push(u);
      const body = u.includes("/account/achievements") ? [{id: 5, done: true, bits: []}] : {race: "Human"};
      return {ok: true, json: async () => body};
    },
  };
  const t = setup({pois, gw2});
  await t.engine.onGame(game());
  await t.engine.idle();
  const last = t.layer.sets()[t.layer.sets().length - 1];
  assert.strictEqual(last.icons.length, 0);
  assert.ok(fetched.some((u) => u.startsWith("https://api.guildwars2.com/v2/account/achievements?access_token=tok")));
  assert.ok(fetched.some((u) => u.startsWith("https://api.guildwars2.com/v2/characters/Ann/core?access_token=tok")));
  // Race is cached per character; achievements wait 5 minutes.
  const n = fetched.length;
  await t.engine.onGame(game({map: 50}));
  await t.engine.onGame(game({map: 15}));
  await t.engine.idle();
  assert.strictEqual(fetched.length, n);
  t.clock.t += 5 * 60 * 1000 + 1;
  await t.engine.onGame(game({map: 50}));
  await t.engine.idle();
  assert.strictEqual(fetched.length, n + 1);
  t.clock.t += 3000;
  await t.engine.tick();
  assert.deepStrictEqual(t.files.json("state.json").race, {Ann: "human"});
});

test("bubble_prefers_info_over_target", async () => {
  const s = setup({pois: [
    poi("t", "a", [0, 0, 0], {behavior: "2"}),
    poi("i", "b", [1.5, 0, 0], {info: "Jump up here", inforange: "5"}),
  ]});
  await s.engine.onGame(game());
  s.engine.onPosition(pos([0, 0, 0]));
  assert.deepStrictEqual(s.engine.bubbleFor([0, 0, 0]), {title: "Nodes", text: "Jump up here", hint: null});
  assert.deepStrictEqual(s.shown[s.shown.length - 1], {title: "Nodes", text: "Jump up here", hint: null});
  // Out of the info range only the target is left: its category name and the hint.
  const far = setup({pois: [
    poi("t", "a", [0, 0, 0], {behavior: "2", "tip-name": "Daily chest"}),
    poi("i", "b", [9, 0, 0], {info: "Jump up here"}),
  ]});
  await far.engine.onGame(game());
  far.engine.onPosition(pos([0, 0, 0]));
  assert.deepStrictEqual(far.engine.bubbleFor([0, 0, 0]), {title: "Daily chest", text: "", hint: "[F] mark done · resets daily"});
  // Nothing near: hidden.
  far.engine.onPosition(pos([100, 0, 0]));
  assert.strictEqual(far.shown[far.shown.length - 1], null);
  // An info marker that is the target too gets the hint.
  const both = setup({pois: [poi("x", "a", [0, 0, 0], {behavior: "101", "tip-description": "Weekly"})]});
  await both.engine.onGame(game());
  assert.deepStrictEqual(both.engine.bubbleFor([0, 0, 0]), {title: "Chests", text: "Weekly", hint: "[F] mark done · resets weekly"});
});

test("reset_words", () => {
  assert.strictEqual(resetWords(1), "until map change");
  assert.strictEqual(resetWords(5), "until map change");
  assert.strictEqual(resetWords(3), "for good");
  assert.strictEqual(resetWords(4), "for a while");
  assert.strictEqual(resetWords(6), "this instance");
  assert.strictEqual(resetWords(7), "daily, this character");
  assert.strictEqual(resetWords(0), null);
});

test("hidden_marker_shows_after_reset_once_a_minute", async () => {
  const s = setup({pois: [poi("c", "a", [0, 0, 0], {behavior: "2", autotrigger: "1"})]});
  s.clock.t = Date.parse("2026-06-01T23:58:00Z");
  await s.engine.onGame(game());
  const id = s.layer.sets()[0].icons[0].id;
  s.engine.onPosition(pos([0, 0, 0]));
  assert.deepStrictEqual(s.layer.hides(), [[id]]);
  s.clock.t = Date.parse("2026-06-02T00:00:30Z");
  await s.engine.tick();
  assert.deepStrictEqual(s.layer.shows(), [[id]]);
  // Still in range but already inside: it doesn't trigger again until the player leaves.
  s.engine.onPosition(pos([0.1, 0, 0]));
  assert.strictEqual(s.layer.hides().length, 1);
  s.engine.onPosition(pos([20, 0, 0]));
  s.engine.onPosition(pos([0, 0, 0]));
  assert.strictEqual(s.layer.hides().length, 2);
});

test("removed_pack_drops_its_state_and_rebuilds", async () => {
  const s = setup({pois: [poi("c", "a", [0, 0, 0], {behavior: "3"})],
    extra: {"state.json": {markers: {"p:c": {t: 1}, "q:z": {t: 2}}, race: {}}}});
  await s.engine.onGame(game());
  assert.strictEqual(s.layer.sets()[0].icons[0].hidden, true);
  await s.files.write("installed.json", JSON.stringify({packs: {}}));
  await store.postInbox(s.files, {type: "removed", pack: "p"});
  await s.engine.tick();
  assert.strictEqual(s.layer.sets()[1].icons.length, 0);
  s.clock.t += 2500;
  await s.engine.tick();
  assert.deepStrictEqual(s.files.json("state.json").markers, {"q:z": {t: 2}});
});

test("reindex_runs_indexer_and_reports_progress", async () => {
  const s = setup({pois: [poi("1", "a", [0, 0, 0])]});
  let release;
  const gate = new Promise((r) => { release = r; });
  const runs = [];
  s.engine.indexPack = async (files, pack, opts) => {
    runs.push(pack);
    opts.onProgress({done: 1, total: 4});
    await gate;
    await files.write("index/p/m15.json", JSON.stringify({pois: [poi("1", "a", [0, 0, 0]), poi("2", "a", [1, 0, 0])], trails: []}));
    await files.write("index/p/meta.json", JSON.stringify({built: 2, format: 2, maps: {15: {icons: 2, trails: 0, parts: 1}}}));
  };
  await s.engine.onGame(game());
  await store.postInbox(s.files, {type: "reindex", pack: "p"});
  await s.engine.tick();
  let st = await store.readStatus(s.files);
  assert.deepStrictEqual(st.indexing, {pack: "p", done: 1, total: 4});
  release();
  await s.engine.idle();
  await s.engine.tick();
  st = await store.readStatus(s.files);
  assert.strictEqual(st.indexing, null);
  // the window reloads a pack's categories when `built` changes
  assert.strictEqual(st.packs.p.built, 2);
  assert.deepStrictEqual(st.packs.p.maps, {15: {icons: 2, trails: 0}});
  assert.deepStrictEqual(runs, ["p"]);
  const sets = s.layer.sets();
  assert.strictEqual(sets[sets.length - 1].icons.length, 2);
});

test("status_written_only_when_changed", async () => {
  const s = setup({pois: [poi("c", "a", [0, 0, 0], {behavior: "2"}), poi("d", "a", [5, 0, 0])]});
  await s.engine.onGame(game());
  await s.engine.tick();
  const st = await store.readStatus(s.files);
  assert.strictEqual(st.map, 15);
  assert.strictEqual(st.shown, 2);
  assert.strictEqual(st.dropped, 0);
  assert.strictEqual(st.doneToday, 0);
  assert.strictEqual(st.indexing, null);
  assert.deepStrictEqual(st.packs, {p: {maps: {15: {icons: 2, trails: 0}}, built: 1}});
  const n = s.files.writes.filter((p) => p === "status.json").length;
  await s.engine.tick();
  await s.engine.tick();
  assert.strictEqual(s.files.writes.filter((p) => p === "status.json").length, n);
  s.engine.onPosition(pos([0, 0, 0]));
  s.engine.onHotkey("interact");
  await s.engine.tick();
  const st2 = await store.readStatus(s.files);
  assert.strictEqual(st2.shown, 1);
  assert.strictEqual(st2.doneToday, 1);
  assert.strictEqual(st2.rev, st.rev + 1);
});

test("build_change_refilters_only_when_markers_care", async () => {
  const s = setup({pois: [poi("1", "a", [0, 0, 0], {profession: "guardian"}), poi("2", "a", [1, 0, 0])]});
  await s.engine.onGame(game());
  assert.strictEqual(s.layer.sets()[0].icons.length, 2);
  await s.engine.onBuild({profession: "Warrior", specializations: []});
  assert.strictEqual(s.layer.sets()[1].icons.length, 1);
  await s.engine.onBuild({profession: "Warrior", specializations: []});
  assert.strictEqual(s.layer.sets().length, 2);
  // Mount changes don't reload when no marker names a mount.
  await s.engine.onGame(game({mount: 2}));
  assert.strictEqual(s.layer.sets().length, 2);
});

// A layer whose set rejects with the given messages in turn (null: resolves).
function failingLayer(results) {
  const l = fakeLayer();
  const ok = l.set;
  l.set = async (p) => {
    const r = results.length ? results.shift() : null;
    if (r === null) return ok(p);
    l.calls.push(["set", p]);
    throw new Error(r);
  };
  return l;
}

test("busy_set_retries_with_growing_delay", async () => {
  const s = setup({pois: [poi("1", "a", [0, 0, 0])]});
  const layer = failingLayer(["busy", "failed", "busy", null]);
  const e = new Engine({files: s.files, layer, gw2: null, now: () => s.clock.t, show: () => {}});
  await e.onGame(game());
  assert.strictEqual(layer.sets().length, 1);
  const at = async (ms, n) => {
    s.clock.t = T0 + ms;
    await e.tick();
    assert.strictEqual(layer.sets().length, n, "at " + ms + " ms");
  };
  await at(400, 1);      // first retry after 500 ms
  await at(500, 2);      // fails: next after 1 s
  await at(1400, 2);
  await at(1500, 3);     // fails: next after 2 s
  await at(3400, 3);
  await at(3500, 4);     // succeeds
  await at(60000, 4);    // no more retries
  // The count started over: the next busy waits 500 ms again.
  const l2 = failingLayer(["busy", null]);
  e.layer = l2;
  await store.postInbox(s.files, {type: "choices"});
  s.clock.t = T0 + 61000; await e.tick();
  assert.strictEqual(l2.sets().length, 1);
  s.clock.t = T0 + 61499; await e.tick();
  assert.strictEqual(l2.sets().length, 1);
  s.clock.t = T0 + 61500; await e.tick();
  assert.strictEqual(l2.sets().length, 2);
});

test("permanent_set_error_waits_for_a_change", async () => {
  const s = setup({pois: [poi("1", "a", [0, 0, 0])]});
  const layer = failingLayer(["too many layers", "no layers", "bad icon: pos", null]);
  const e = new Engine({files: s.files, layer, gw2: null, now: () => s.clock.t, show: () => {}});
  await e.onGame(game());
  for (let ms = 500; ms <= 120000; ms += 500) {
    s.clock.t = T0 + ms;
    await e.tick();
  }
  assert.strictEqual(layer.sets().length, 1);
  // A choices change tries again; so does a map change.
  await store.postInbox(s.files, {type: "choices"});
  await e.tick();
  assert.strictEqual(layer.sets().length, 2);
  await e.onGame(game({map: 50}));
  assert.strictEqual(layer.sets().length, 3);
  // A reindex too (it reloads the map), and this one goes through.
  e.indexPack = async () => {};
  await store.postInbox(s.files, {type: "reindex", pack: "p"});
  await e.tick();
  await e.idle();
  assert.strictEqual(layer.sets().length, 4);
  s.clock.t += 60000;
  await e.tick();
  assert.strictEqual(layer.sets().length, 4);
});

test("inverted_markers_trigger_while_hidden", async () => {
  const s = setup({pois: [
    poi("f", "a", [0, 0, 0], {behavior: "3", invertbehavior: "1"}),
    poi("auto", "a", [50, 0, 0], {behavior: "3", invertbehavior: "1", autotrigger: "1"}),
  ]});
  await s.engine.onGame(game());
  const set = s.layer.sets()[0];
  const ids = s.engine.layerIds();
  assert.ok(set.icons.every((i) => i.hidden === true));
  // With F, as the interact target.
  s.engine.onPosition(pos([0.5, 0, 0]));
  assert.ok(s.engine.bubbleFor([0.5, 0, 0]).hint.startsWith("[F] mark done"));
  s.engine.onHotkey("interact");
  assert.deepStrictEqual(s.layer.shows(), [[idOf(set, "p:f", ids)]]);
  // In range, by itself.
  s.engine.onPosition(pos([50, 0, 1]));
  assert.deepStrictEqual(s.layer.shows()[1], [idOf(set, "p:auto", ids)]);
  assert.deepStrictEqual(s.layer.hides(), []);
});

test("old_map_markers_dont_trigger_during_map_load", async () => {
  const s = setup({
    pois: [poi("old", "a", [100, 0, 100], {behavior: "3", autotrigger: "1", info: "old map"})],
    extra: {"index/p/m16.json": {pois: [], trails: []}},
  });
  s.files.data.set("index/p/meta.json", JSON.stringify({built: 1, format: 2, maps: {15: {icons: 1, trails: 0, parts: 1}, 16: {icons: 0, trails: 0, parts: 1}}}));
  await s.engine.onGame(game());
  // m16.json is slow to read
  let release;
  const gate = new Promise((r) => { release = r; });
  const read = s.files.read;
  s.files.read = async (path) => { if (path === "index/p/m16.json") await gate; return read(path); };
  const loading = s.engine.onGame(game({map: 16}));
  // a position on the new map at the old marker's coordinates, while the load is still running
  s.engine.onPosition(pos([100, 0, 100], 16));
  s.engine.onHotkey("interact");
  assert.deepStrictEqual(s.engine.state.markers, {});
  assert.deepStrictEqual(s.layer.hides(), []);
  assert.strictEqual(s.engine.target, null);
  assert.ok(s.shown.every((b) => b === null));
  release();
  await loading;
  assert.deepStrictEqual(s.engine.state.markers, {});
  // a position that came before the game feed's map change isn't used against the old map either
  const t = setup({pois: [poi("old", "a", [5, 0, 5], {behavior: "3", autotrigger: "1"})]});
  await t.engine.onGame(game());
  t.engine.onPosition(pos([5, 0, 5], 16));
  await t.engine.onGame(game({combat: true}));
  await t.engine.serial(() => t.engine.rebuild());
  assert.deepStrictEqual(t.engine.state.markers, {});
});

test("read_failure_isnt_taken_as_a_missing_file", async () => {
  // store: "not found" and broken JSON give the fallback; any other error is thrown
  const f = fakeFiles({"bad.json": "{nope"});
  assert.strictEqual(await store.readJson(f, "none.json", 7), 7);
  assert.strictEqual(await store.readJson(f, "bad.json", 7), 7);
  f.read = async () => { throw new Error("failed"); };
  await assert.rejects(store.readJson(f, "x.json", 7), /failed/);

  // engine: state.json, installed.json and choices.json can't be read for a while
  const s = setup({pois: [poi("c", "a", [0, 0, 0], {behavior: "3", autotrigger: "1"})],
    extra: {"state.json": {markers: {"p:old": {t: 1}}, race: {}}, "choices.json": {"p:b": false}}});
  const read = s.files.read;
  let broken = true;
  s.files.read = async (path) => {
    if (broken && /^(state|installed|choices)\.json$/.test(path)) throw new Error("no answer");
    return read(path);
  };
  await s.engine.onGame(game());
  await s.engine.tick();
  s.clock.t += 5000;
  await s.engine.tick();
  // nothing cached as empty, nothing written over the saved files
  assert.strictEqual(s.engine.state, null);
  assert.strictEqual(s.engine.installed, null);
  assert.strictEqual(s.engine.choices, null);
  assert.ok(!s.files.writes.includes("state.json"));
  assert.deepStrictEqual(s.files.json("state.json").markers, {"p:old": {t: 1}});
  assert.deepStrictEqual(s.layer.sets(), []);
  // once reads work again the map loads on a later tick, with the saved state kept
  broken = false;
  s.clock.t += 5000;
  await s.engine.tick();
  await s.engine.idle();
  assert.strictEqual(s.layer.sets().length, 1);
  assert.strictEqual(s.layer.sets()[0].icons.length, 1);
  assert.deepStrictEqual(s.engine.state.markers["p:old"], {t: 1});
  assert.strictEqual(s.engine.choices["p:b"], false);
});

test("pack_without_index_is_indexed_again_once_a_session", async () => {
  const s = setup();
  s.files.data.delete("index/p/meta.json");
  s.files.data.delete("index/p/m15.json");
  const runs = [];
  s.engine.indexPack = async (files, pack) => {
    runs.push(pack);
    if (runs.length > 1) return; // a second run fails to write anything
    await files.write("index/p/m15.json", JSON.stringify({pois: [poi("1", "a", [0, 0, 0])], trails: []}));
    await files.write("index/p/meta.json", JSON.stringify({built: 2, format: 2, maps: {15: {icons: 1, trails: 0, parts: 1}}}));
  };
  await s.engine.tick();
  await s.engine.idle();
  assert.deepStrictEqual(runs, ["p"]);
  await s.engine.onGame(game());
  assert.strictEqual(s.layer.sets()[0].icons.length, 1);
  // the index goes missing again: not redone in the same session
  s.files.data.delete("index/p/meta.json");
  s.engine.forget("p");
  await s.engine.tick();
  await s.engine.idle();
  assert.deepStrictEqual(runs, ["p"]);
});

test("index_without_format_is_indexed_again_once", async () => {
  const s = setup();
  s.files.data.set("index/p/meta.json", JSON.stringify({built: 1, maps: {15: {icons: 1, trails: 0, parts: 1}}}));
  const runs = [];
  s.engine.indexPack = async (files, pack, opts) => { runs.push([pack, opts.probe]); throw new Error("fails"); };
  await s.engine.tick();
  await s.engine.idle();
  assert.strictEqual(runs.length, 1);
  assert.strictEqual(runs[0][0], "p");
  await s.engine.onGame(game());
  await s.engine.tick();
  await s.engine.idle();
  assert.strictEqual(runs.length, 1);
});

test("engine_hands_its_probe_to_the_indexer", async () => {
  const probe = async () => null;
  const s = setup();
  s.engine.probe = probe;
  let got;
  s.engine.indexPack = async (files, pack, opts) => { got = opts.probe; };
  s.engine.reindex("p");
  await s.engine.idle();
  assert.strictEqual(got, probe);
});

test("old_format_index_keeps_serving_while_it_is_indexed_again", async () => {
  const s = setup({pois: [poi("1", "a", [0, 0, 0])]});
  s.files.data.set("index/p/meta.json", JSON.stringify({built: 1, maps: {15: {icons: 1, trails: 0, parts: 1}}}));
  let release;
  const gate = new Promise((r) => { release = r; });
  let started = 0;
  s.engine.indexPack = async () => { started++; await gate; };
  await s.engine.onGame(game());
  await s.engine.tick();
  assert.strictEqual(started, 1);
  assert.ok(s.layer.sets().length > 0);
  assert.strictEqual(s.layer.sets()[0].icons.length, 1);
  release();
  await s.engine.idle();
});

// ---- themes ----

const artBytes = async () => new ArrayBuffer(4);
const kpoi = (g, k) => ({g: "p:" + g, c: "a", p: [1, 2, 3], k, a: {iconfile: "packs/p.taco/icon.png"}});
// A .trl: 8-byte header (version, map), then float32 triples.
function trl(map, pts) {
  const b = Buffer.alloc(8 + pts.length * 12);
  b.writeInt32LE(0, 0);
  b.writeInt32LE(map, 4);
  pts.forEach((p, i) => p.forEach((v, j) => b.writeFloatLE(v, 8 + i * 12 + j * 4)));
  return b;
}
const textures = (set) => set.icons.map((i) => i.texture).concat(set.trails.map((t) => t.texture));

test("themes_default_to_beacon_once_the_art_is_copied", async () => {
  const s = setup({pois: [kpoi("1", "waypoint")], fetchBytes: artBytes});
  await s.engine.idle();
  assert.ok(s.files.data.has("themes/stamp.json"));
  await s.engine.onGame(game());
  const sets = s.layer.sets();
  assert.strictEqual(sets.length, 1);
  assert.strictEqual(sets[0].icons[0].texture, "themes/beacon/waypoint.png");
});

test("themes_message_redraws_with_the_new_choice_without_indexing", async () => {
  const s = setup({pois: [kpoi("1", "waypoint")], fetchBytes: artBytes});
  let indexed = 0;
  s.engine.indexPack = async () => { indexed++; };
  await s.engine.idle();
  await s.engine.onGame(game());
  await store.writeJson(s.files, "themes.json", {icons: "glyph", trails: "pack"});
  await store.postInbox(s.files, {type: "themes"});
  await s.engine.tick();
  await s.engine.idle();
  const sets = s.layer.sets();
  assert.strictEqual(sets.length, 2);
  assert.strictEqual(sets[1].icons[0].texture, "themes/glyph/waypoint.png");
  assert.strictEqual(indexed, 0);
  // Pack for icons too: the pack's own image.
  await store.writeJson(s.files, "themes.json", {icons: "pack", trails: "pack"});
  await store.postInbox(s.files, {type: "themes"});
  await s.engine.tick();
  await s.engine.idle();
  assert.strictEqual(s.layer.sets()[2].icons[0].texture, "packs/p.taco/icon.png");
});

test("art_that_cant_be_copied_means_pack_images", async () => {
  const trails = [{g: "p:t", c: "a", f: "packs/p.taco/t.trl", m: "foot", t: true, a: {traildata: "packs/p.taco/t.trl"}}];
  const s = setup({pois: [kpoi("1", "waypoint")], trails, fetchBytes: async () => { throw new Error("404"); }});
  s.files.data.set("packs/p.taco/t.trl", trl(15, [[0, 0, 0], [0, 0, 100]]));
  await s.engine.onGame(game());
  await s.engine.idle();
  await store.writeJson(s.files, "themes.json", {icons: "gilded", trails: "glyph"});
  await store.postInbox(s.files, {type: "themes"});
  await s.engine.tick();
  await s.engine.idle();
  const sets = s.layer.sets();
  assert.ok(sets.length >= 2);
  for (const set of sets) {
    assert.strictEqual(set.icons.length, 1); // no badges
    for (const t of textures(set)) assert.ok(!String(t).startsWith("themes/"), t);
  }
  assert.ok(!s.files.data.has("themes/stamp.json"));
});

const moded = (id, cat) => ({g: "p:" + id, c: cat || "a", f: "packs/p.taco/" + id + ".trl", m: "foot", t: true,
  a: {traildata: "packs/p.taco/" + id + ".trl"}});
const line = trl(15, [[0, 0, 0], [0, 0, 100]]);
const badgesOf = (set) => set.icons.filter((i) => /badge-/.test(i.texture));
// Counts reads of each path; reads of paths in `gated` wait until gate.open().
function watchReads(files, gated) {
  const reads = [];
  const read = files.read;
  let open;
  const gate = new Promise((r) => { open = r; });
  files.read = async (p, ...rest) => {
    reads.push(p);
    if (gated && gated.includes(p)) await gate;
    return read(p, ...rest);
  };
  return {reads, open, count: (p) => reads.filter((x) => x === p).length};
}

test("badges_follow_the_first_draw_once_and_load_once_per_map", async () => {
  const trails = [moded("t"), Object.assign(moded("u"), {m: undefined}), moded("off", "b")];
  const s = setup({trails, fetchBytes: artBytes, extra: {"choices.json": {"p:b": false}}});
  for (const id of ["t", "u", "off"]) s.files.data.set("packs/p.taco/" + id + ".trl", line);
  const w = watchReads(s.files);
  await s.engine.idle();
  await s.engine.onGame(game());
  await s.engine.idle();
  let sets = s.layer.sets();
  // drawn at once without badges, then once more when the points are in; no third draw
  assert.strictEqual(sets.length, 2);
  assert.strictEqual(badgesOf(sets[0]).length, 0);
  assert.strictEqual(badgesOf(sets[1]).length, 4); // at 5, 35, 65 and 95 m
  assert.strictEqual(sets[1].trails[0].texture, "themes/beacon/trail.png");
  // another rebuild on the same map: no new reads, no extra follow-up
  await store.postInbox(s.files, {type: "choices"});
  await s.engine.tick();
  await s.engine.idle();
  sets = s.layer.sets();
  assert.strictEqual(sets.length, 3);
  assert.strictEqual(badgesOf(sets[2]).length, 4);
  assert.strictEqual(w.count("packs/p.taco/t.trl"), 1);
  // a trail without a mode, or in a category that is off, isn't read
  assert.strictEqual(w.count("packs/p.taco/u.trl"), 0);
  assert.strictEqual(w.count("packs/p.taco/off.trl"), 0);
  // another map, then back: read again
  await s.engine.onGame(game({map: 50}));
  await s.engine.onGame(game());
  await s.engine.idle();
  assert.strictEqual(w.count("packs/p.taco/t.trl"), 2);
});

test("a_missing_trl_file_doesnt_loop", async () => {
  const s = setup({trails: [moded("t")], fetchBytes: artBytes});
  await s.engine.idle();
  await s.engine.onGame(game());
  await s.engine.idle();
  assert.strictEqual(s.layer.sets().length, 1);
});

test("first_draw_is_pack_until_the_art_is_copied_then_one_themed_draw", async () => {
  let open;
  const gate = new Promise((r) => { open = r; });
  const s = setup({pois: [kpoi("1", "waypoint")], fetchBytes: async () => { await gate; return new ArrayBuffer(4); }});
  await s.engine.onGame(game());
  assert.strictEqual(s.layer.sets().length, 1);
  assert.strictEqual(s.layer.sets()[0].icons[0].texture, "packs/p.taco/icon.png");
  open();
  await s.engine.idle();
  const sets = s.layer.sets();
  assert.strictEqual(sets.length, 2);
  assert.strictEqual(sets[1].icons[0].texture, "themes/beacon/waypoint.png");
});

test("a_map_change_doesnt_wait_for_old_trail_reads", async () => {
  const s = setup({trails: [moded("t")], fetchBytes: artBytes});
  s.files.data.set("packs/p.taco/t.trl", line);
  const w = watchReads(s.files, ["packs/p.taco/t.trl"]);
  await s.engine.idle();
  await s.engine.onGame(game());
  assert.strictEqual(s.layer.sets().length, 1);
  await s.engine.onGame(game({map: 50}));
  // the new map is drawn while the old map's read is still held
  let sets = s.layer.sets();
  assert.strictEqual(sets.length, 2);
  assert.strictEqual(sets[1].map, 50);
  w.open();
  await s.engine.idle();
  // the old map's points arrive late: no draw for them
  sets = s.layer.sets();
  assert.strictEqual(sets.length, 2);
});

test("two_themes_messages_in_a_row_the_last_wins", async () => {
  const s = setup({pois: [kpoi("1", "waypoint")], fetchBytes: artBytes});
  await s.engine.idle();
  await s.engine.onGame(game());
  await store.writeJson(s.files, "themes.json", {icons: "glyph", trails: "beacon"});
  await store.postInbox(s.files, {type: "themes"});
  await store.writeJson(s.files, "themes.json", {icons: "gilded", trails: "beacon"});
  await store.postInbox(s.files, {type: "themes"});
  await s.engine.tick();
  await s.engine.idle();
  const sets = s.layer.sets();
  assert.strictEqual(sets[sets.length - 1].icons[0].texture, "themes/gilded/waypoint.png");
  for (const set of sets) assert.notStrictEqual(set.icons[0].texture, "packs/p.taco/icon.png");
});

test("badges_dont_count_as_shown", async () => {
  const trails = [moded("t"), Object.assign(moded("h"), {a: {traildata: "packs/p.taco/h.trl", behavior: "3"}})];
  const s = setup({pois: [kpoi("1", "waypoint")], trails, fetchBytes: artBytes});
  s.files.data.set("packs/p.taco/t.trl", line);
  s.files.data.set("packs/p.taco/h.trl", line);
  // the second trail was used for good: it and its badges are hidden
  s.files.data.set("state.json", JSON.stringify({markers: {"p:h": {t: T0 - 1000}}, race: {}}));
  await s.engine.idle();
  await s.engine.onGame(game());
  await s.engine.idle();
  const last = s.layer.sets()[s.layer.sets().length - 1];
  assert.strictEqual(badgesOf(last).length, 8);
  await s.engine.tick();
  // one icon and one trail shown; the hidden trail and all badges don't count
  assert.strictEqual(s.files.json("status.json").shown, 2);
});

test("only badge spots are kept, never a trail's points", async () => {
  // 2001 points along 100 m, and a 100 km trail
  const dense = [];
  for (let i = 0; i <= 2000; i++) dense.push([0, 0, i / 20]);
  const s = setup({trails: [moded("t"), moded("long")], fetchBytes: artBytes});
  s.files.data.set("packs/p.taco/t.trl", trl(15, dense));
  s.files.data.set("packs/p.taco/long.trl", trl(15, [[0, 0, 0], [0, 0, 100000]]));
  await s.engine.idle();
  await s.engine.onGame(game());
  await s.engine.idle();
  const t = s.engine.spots.get("packs/p.taco/t.trl");
  assert.strictEqual(t.length, 4);
  assert.deepStrictEqual(t.map((p) => Math.round(p[2])), [5, 35, 65, 95]);
  const cap = require("./themes.js").BADGE.maxPerTrail;
  assert.ok(cap > 0 && cap <= 1024);
  assert.strictEqual(s.engine.spots.get("packs/p.taco/long.trl").length, cap);
  const last = s.layer.sets()[s.layer.sets().length - 1];
  assert.strictEqual(badgesOf(last).length, 4 + cap);
});
