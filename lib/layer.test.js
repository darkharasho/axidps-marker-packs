const test = require("node:test");
const assert = require("node:assert");
const {buildLayer, badgeSpots, MAX_ICONS} = require("./layer.js");
const filters = require("./filters.js");

const cats = [
  {path: "a", display: "A", parent: null, defaultOn: true, separator: false, hidden: false, children: ["a.b"]},
  {path: "a.b", display: "B", parent: "a", defaultOn: true, separator: false, hidden: false, children: []},
  {path: "h", display: "H", parent: null, defaultOn: true, separator: false, hidden: true, children: []},
];
const fctx = filters.makeContext({now: Date.parse("2026-06-01T00:00:00Z")});
const ctx = {filter: fctx, behavior: {now: Date.parse("2026-06-01T00:00:00Z"), mapEnteredAt: 0, shard: 1, character: "A"}};
const poi = (g, c, p, a) => ({g, c, p, a: a || {}});
const run = (extra) => buildLayer(Object.assign({map: 1, entries: [], off: new Set(), ctx, state: {}, player: null}, extra));

test("maps_attributes_and_units", () => {
  const r = run({entries: [{pack: "p", cats, trails: [], pois: [poi("p:1", "a", [10, 20, 30],
    {iconsize: "2", heightoffset: "3", fadefar: "3937", color: "ff0000", "rotate-y": "90", iconfile: "packs/p.taco/x.png"})]}]});
  const i = r.payload.icons[0];
  assert.strictEqual(i.size, 4);
  assert.deepStrictEqual(i.pos, [10, 23, 30]);
  assert.ok(Math.abs(i.fadeFar - 100) < 0.01);
  assert.strictEqual(i.color, "#ff0000");
  assert.deepStrictEqual(i.rotate, [0, 90, 0]);
  assert.strictEqual(i.texture, "packs/p.taco/x.png");
  assert.strictEqual(r.ids.get(i.id), "p:1");
  assert.strictEqual(r.payload.map, 1);
  assert.strictEqual(i.minSize, 5);
  assert.strictEqual(i.maxSize, 2048);
});

test("min_and_max_size_from_attributes", () => {
  const r = run({entries: [{pack: "p", cats, trails: [], pois: [
    poi("p:1", "a", [1, 2, 3], {minsize: "12", maxsize: "64"}),
    poi("p:2", "a", [1, 2, 3], {minsize: "-1", maxsize: "x"})]}]});
  assert.deepStrictEqual([r.payload.icons[0].minSize, r.payload.icons[0].maxSize], [12, 64]);
  assert.deepStrictEqual([r.payload.icons[1].minSize, r.payload.icons[1].maxSize], [5, 2048]);
});

test("bare_rotate_forms", () => {
  const r = run({entries: [{pack: "p", cats, trails: [], pois: [
    poi("p:1", "a", [1, 2, 3], {rotate: "10, 20, 30"}),
    poi("p:2", "a", [1, 2, 3], {rotate: "45"}),
    poi("p:3", "a", [1, 2, 3], {rotate: "45", "rotate-x": "90"})]}]});
  assert.deepStrictEqual(r.payload.icons.map((i) => i.rotate), [[10, 20, 30], [0, 45, 0], [90, 45, 0]]);
});

test("trail_colour_alpha_fades_and_behavior_hidden", () => {
  const trails = [{g: "p:t1", c: "a", f: "x", a: {traildata: "t", color: "80ff0000", alpha: "0.5",
    fadenear: "1000", fadefar: "2000", behavior: "1"}}];
  const r = run({entries: [{pack: "p", cats, pois: [], trails}], state: {"p:t1": {t: ctx.behavior.now - 1000}}});
  const t = r.payload.trails[0];
  assert.strictEqual(t.color, "#ff000080");
  assert.strictEqual(t.alpha, 0.5);
  assert.ok(Math.abs(t.fadeNear - 25.4) < 1e-9 && Math.abs(t.fadeFar - 50.8) < 1e-9);
  assert.strictEqual(t.hidden, true);
});

test("colour_alpha_and_bad_values", () => {
  const r = run({entries: [{pack: "p", cats, trails: [], pois: [
    poi("p:1", "a", [1, 2, 3], {color: "80ff0000", alpha: "2", iconsize: "x", fadenear: "-5", canfade: "1"}),
    poi("p:2", "a", [1, 2, 3], {color: "zz", canfade: "0"}),
  ]}]});
  const [a, b] = r.payload.icons;
  assert.strictEqual(a.color, "#ff000080");
  assert.ok(!("alpha" in a));
  assert.strictEqual(a.size, 2);
  assert.strictEqual(a.fadeNear, -1);
  assert.ok(!("color" in b));
  assert.strictEqual(b.fadeNear, -1);
  assert.strictEqual(b.fadeFar, -1);
  assert.ok(!("rotate" in b));
});

test("off_category_hides_subtree", () => {
  const entries = [{pack: "p", cats, trails: [], pois: [
    poi("p:1", "a.b", [1, 2, 3]), poi("p:2", "a", [1, 2, 3]), poi("p:3", "h", [1, 2, 3])]}];
  assert.deepStrictEqual([...run({entries, off: new Set(["p:a"])}).ids.values()], []);
  assert.deepStrictEqual([...run({entries, off: new Set(["p:a.b"])}).ids.values()], ["p:2"]);
  assert.deepStrictEqual([...run({entries, off: new Set(["q:a"])}).ids.values()], ["p:1", "p:2"]);
});

test("filtered_markers_are_left_out", () => {
  const entries = [{pack: "p", cats, trails: [], pois: [
    poi("p:1", "a", [1, 2, 3], {festival: "halloween"}), poi("p:2", "a", [1, 2, 3])]}];
  assert.deepStrictEqual([...run({entries}).ids.values()], ["p:2"]);
});

test("caps_icons_keeping_the_nearest", () => {
  const pois = [];
  for (let k = 0; k < 33000; k++) pois.push(poi("p:" + k, "a", [k, 0, 0]));
  const t0 = Date.now();
  const r = run({entries: [{pack: "p", cats, trails: [], pois}], player: [0, 0, 0]});
  assert.ok(Date.now() - t0 < 2000);
  assert.strictEqual(r.payload.icons.length, MAX_ICONS);
  assert.strictEqual(r.dropped, 232);
  assert.ok(r.payload.icons.every((i) => i.pos[0] < 32768));
  assert.strictEqual(new Set(r.payload.icons.map((i) => i.id)).size, MAX_ICONS);
  const free = run({entries: [{pack: "p", cats, trails: [], pois}]});
  assert.strictEqual(free.payload.icons.length, MAX_ICONS);
  assert.strictEqual(free.ids.get(1), "p:0");
});

test("behavior_hidden_marker_is_hidden_not_dropped", () => {
  const entries = [{pack: "p", cats, trails: [], pois: [
    poi("p:1", "a", [1, 2, 3], {behavior: "1"}), poi("p:2", "a", [1, 2, 3], {behavior: "1"})]}];
  const r = run({entries, state: {"p:1": {t: ctx.behavior.now - 1000}}});
  assert.strictEqual(r.payload.icons.length, 2);
  assert.strictEqual(r.payload.icons[0].hidden, true);
  assert.ok(!("hidden" in r.payload.icons[1]));
});

test("trail_wall_and_width", () => {
  const trails = [
    {g: "p:t1", c: "a", f: "x", a: {traildata: "packs/p.taco/t.trl", texture: "packs/p.taco/t.png", trailscale: "2", iswall: "true", animspeed: "0"}},
    {g: "p:t2", c: "a", f: "x", a: {traildata: "packs/p.taco/u.trl"}},
    {g: "p:t3", c: "a", f: "x", a: {}},
  ];
  const r = run({entries: [{pack: "p", cats, pois: [poi("p:1", "a", [1, 2, 3])], trails}]});
  assert.strictEqual(r.payload.trails.length, 2);
  const [t, u] = r.payload.trails;
  assert.strictEqual(t.width, 1);
  assert.strictEqual(t.wall, true);
  assert.strictEqual(t.file, "packs/p.taco/t.trl");
  assert.strictEqual(t.animSpeed, 0);
  assert.ok(!("wall" in u));
  assert.strictEqual(u.width, 0.5);
  assert.deepStrictEqual([r.payload.icons[0].id, t.id, u.id], [1, 2, 3]);
  assert.strictEqual(r.ids.get(3), "p:t2");
});

test("trails_over_the_cap_are_dropped", () => {
  const trails = [];
  for (let k = 0; k < 2050; k++) trails.push({g: "p:t" + k, c: "a", f: "x", a: {traildata: "t"}});
  const r = run({entries: [{pack: "p", cats, pois: [], trails}]});
  assert.strictEqual(r.payload.trails.length, 2048);
  assert.strictEqual(r.dropped, 2);
});

test("out_of_f32_range_values_drop_only_that_marker", () => {
  const r = run({entries: [{pack: "p", cats, trails: [{g: "p:t", c: "a", a: {traildata: "t.trl", trailscale: "1e39"}}], pois: [
    poi("p:far", "a", [1e39, 0, 0]),
    poi("p:lift", "a", [1, 2, 3], {heightoffset: "1e300"}),
    poi("p:big", "a", [1, 2, 3], {iconsize: "1e39", fadefar: "1e45", minsize: "1e39", "rotate-y": "1e39"}),
    poi("p:ok", "a", [4, 5, 6]),
  ]}]});
  const icons = r.payload.icons;
  assert.deepStrictEqual(icons.map((i) => r.ids.get(i.id)), ["p:lift", "p:big", "p:ok"]);
  // a heightOffset past f32 counts as absent (the default lift), not as the position
  assert.deepStrictEqual(icons[0].pos, [1, 3.5, 3]);
  const big = icons[1];
  assert.strictEqual(big.size, 2);
  assert.strictEqual(big.minSize, 5);
  assert.strictEqual(big.fadeFar, undefined);
  assert.strictEqual(big.rotate, undefined);
  assert.strictEqual(r.payload.trails[0].width, 0.5);
  for (const i of icons) assert.ok(i.pos.every((v) => Math.abs(v) <= 3.4e38));
});

test("fade_zero_or_less_means_no_fade", () => {
  const r = run({entries: [{pack: "p", cats, trails: [], pois: [
    poi("p:1", "a", [1, 2, 3], {fadenear: "0", fadefar: "0"}),
    poi("p:2", "a", [1, 2, 3], {fadenear: "-3", fadefar: "-1"}),
  ]}]});
  for (const i of r.payload.icons) {
    assert.strictEqual(i.fadeNear, -1);
    assert.strictEqual(i.fadeFar, -1);
  }
});

// Themes
const th = (icons, trails) => ({icons: icons || "pack", trails: trails || "pack"});
const themed = (poiExtra, a) => run({theme: th("gilded"), entries: [{pack: "p", cats, pois: [Object.assign(poi("p:1", "a", [1, 2, 3], a), poiExtra)]}]}).payload.icons[0];

test("themed icon replaces the texture, size and limits, keeps alpha, drops color", () => {
  const i = themed({k: "chest"}, {iconsize: "1", color: "ff0000", alpha: "0.5", minsize: "1", iconfile: "x.png"});
  assert.strictEqual(i.texture, "themes/gilded/chest.png");
  assert.strictEqual(i.size, 1.5);
  assert.strictEqual(i.minSize, 22);
  assert.strictEqual(i.maxSize, 60);
  assert.strictEqual(i.alpha, 0.5);
  assert.ok(!("color" in i));
});
test("themed icon size clamps; absent iconsize is 1", () => {
  assert.strictEqual(themed({k: "chest"}, {iconsize: "0.2"}).size, 1.125);
  assert.strictEqual(themed({k: "chest"}, {}).size, 1.5);
});
test("themed icon keeps the pack image when enlarged, rotated or kindless", () => {
  assert.strictEqual(themed({k: "chest"}, {iconsize: "4", iconfile: "x.png"}).texture, "x.png");
  assert.strictEqual(themed({k: "chest"}, {"rotate-x": "90", iconfile: "x.png"}).texture, "x.png");
  const i = themed({}, {iconfile: "x.png", color: "ff0000"});
  assert.strictEqual(i.texture, "x.png");
  assert.strictEqual(i.color, "#ff0000");
});

const tline = (extra, a) => Object.assign({g: "p:t1", c: "a", f: "p/t.trl", a: Object.assign({traildata: "p/t.trl", texture: "p/t.png"}, a)}, extra);
const runT = (rec, opts) => run(Object.assign({theme: th("pack", "beacon"), entries: [{pack: "p", cats, pois: [], trails: [rec]}]}, opts));
test("themed trail textures", () => {
  assert.strictEqual(runT(tline({t: true})).payload.trails[0].texture, "themes/beacon/trail.png");
  assert.ok(!("color" in runT(tline({t: true})).payload.trails[0]));
  const c = runT(tline({t: true}, {color: "00ff00"})).payload.trails[0];
  assert.strictEqual(c.texture, "themes/beacon/trail-tint.png");
  assert.strictEqual(c.color, "#00ff00");
  assert.strictEqual(runT(tline({t: true}, {iswall: "1"})).payload.trails[0].texture, "p/t.png");
  assert.strictEqual(runT(tline({})).payload.trails[0].texture, "p/t.png");
});

const pts = new Map([["p/t.trl", [[0, 0, 0], [70, 0, 0]]]]);
test("badges along a trail", () => {
  const r = runT(tline({m: "foot"}), {points: pts});
  assert.deepStrictEqual(r.payload.icons.map((i) => i.pos[0]), [5, 35, 65]);
  const b = r.payload.icons[0];
  assert.strictEqual(b.texture, "themes/beacon/badge-foot.png");
  assert.deepStrictEqual([b.size, b.minSize, b.maxSize, b.fadeNear, b.fadeFar], [1, 18, 40, 40, 70]);
  assert.strictEqual(b.id, 2);
  assert.strictEqual(r.ids.get(b.id), "p:t1");
  assert.strictEqual(r.dropped, 0);
  assert.deepStrictEqual([...r.badges], [2, 3, 4]);
  assert.strictEqual(runT(tline({})).badges.size, 0);
});
test("badges: hidden, filtered, pack, short trail", () => {
  const hid = runT(tline({m: "foot"}, {behavior: "1"}), {points: pts, state: {"p:t1": {t: ctx.behavior.now - 1000}}});
  assert.strictEqual(hid.payload.icons.length, 3);
  assert.ok(hid.payload.icons.every((i) => i.hidden === true));
  const off = runT(tline({m: "foot"}), {points: pts, off: new Set(["p:a"])});
  assert.strictEqual(off.payload.icons.length, 0);
  assert.strictEqual(run({theme: th("pack", "pack"), points: pts, entries: [{pack: "p", cats, pois: [], trails: [tline({m: "foot"})]}]}).payload.icons.length, 0);
  assert.strictEqual(runT(tline({m: "foot"}), {points: new Map([["p/t.trl", [[0, 0, 0]]]])}).payload.icons.length, 0);
});
test("badges give way to real icons and are not dropped", () => {
  const pois = [];
  for (let k = 0; k < MAX_ICONS; k++) pois.push(poi("p:" + k, "a", [k, 0, 0]));
  const r = runT(tline({m: "foot"}), {points: pts, entries: [{pack: "p", cats, pois, trails: [tline({m: "foot"})]}]});
  assert.strictEqual(r.payload.icons.length, MAX_ICONS);
  assert.strictEqual(r.dropped, 0);
});

test("badges are lifted by BADGE.lift", () => {
  const r = runT(tline({m: "foot"}), {points: pts});
  assert.deepStrictEqual(r.payload.icons[0].pos, [5, 1, 0]);
});
test("a huge trail stops at the room left", () => {
  const big = new Map([["p/t.trl", [[-3e38, 0, 0], [3e38, 0, 0]]]]);
  const t0 = Date.now();
  const r = runT(tline({m: "foot"}), {points: big});
  assert.ok(Date.now() - t0 < 1000);
  assert.ok(r.payload.icons.length <= MAX_ICONS);
});
test("a huge trail fills at most the room", () => {
  const big = new Map([["p/t.trl", [[0, 0, 0], [1e30, 0, 0]]]]);
  const pois = [];
  for (let k = 0; k < MAX_ICONS - 2; k++) pois.push(poi("p:" + k, "a", [k, 0, 0]));
  const r = runT(tline({m: "foot"}), {points: big, entries: [{pack: "p", cats, pois, trails: [tline({m: "foot"})]}]});
  assert.strictEqual(r.payload.icons.length, MAX_ICONS);
});
test("partial room, multi-segment carry-over and a bad rotate", () => {
  const multi = new Map([["p/t.trl", [[0, 0, 0], [10, 0, 0], [10, 0, 60]]]]);
  const r = runT(tline({m: "foot"}), {points: multi});
  assert.deepStrictEqual(r.payload.icons.map((i) => [i.pos[0], i.pos[2]]), [[5, 0], [10, 25], [10, 55]]);
  const pois = [];
  for (let k = 0; k < MAX_ICONS - 1; k++) pois.push(poi("p:" + k, "a", [k, 0, 0]));
  const p = runT(tline({m: "foot"}), {points: pts, entries: [{pack: "p", cats, pois, trails: [tline({m: "foot"})]}]});
  assert.strictEqual(p.payload.icons.length, MAX_ICONS);
  assert.strictEqual(themed({k: "chest"}, {rotate: "abc", iconfile: "x.png"}).texture, "themes/gilded/chest.png");
});

test("precomputed badge spots are used and cut to the room left", () => {
  const spots = new Map([["p/t.trl", [[1, 2, 3], [4, 5, 6]]]]);
  const r = runT(tline({m: "foot"}), {spots});
  assert.deepStrictEqual(r.payload.icons.map((i) => i.pos), [[1, 2, 3], [4, 5, 6]]);
  const pois = [];
  for (let k = 0; k < MAX_ICONS - 1; k++) pois.push(poi("p:" + k, "a", [k, 0, 0]));
  const full = runT(tline({m: "foot"}), {spots, entries: [{pack: "p", cats, pois, trails: [tline({m: "foot"})]}]});
  assert.strictEqual(full.payload.icons.length, MAX_ICONS);
  assert.deepStrictEqual(full.payload.icons[MAX_ICONS - 1].pos, [1, 2, 3]);
  // the cap: a spot list is at most `max` long
  assert.strictEqual(badgeSpots([[0, 0, 0], [0, 0, 1e6]], 7).length, 7);
});
