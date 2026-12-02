const test = require("node:test");
const assert = require("node:assert");
const {treeRows, toggle, countRecords, countLabel, footerText, builtChanges, themeRows} = require("./categories.js");

// cats.json entries for one pack, from [path, display, extra] triples; parents and children are filled in.
function cats(list) {
  const out = list.map(([path, display, extra]) => Object.assign({
    path, display, parent: path.includes(".") ? path.slice(0, path.lastIndexOf(".")) : null,
    defaultOn: true, separator: false, hidden: false, children: [], festival: null,
  }, extra || {}));
  const by = new Map(out.map((c) => [c.path, c]));
  for (const c of out) if (c.parent !== null) by.get(c.parent).children.push(c.path);
  return out;
}

const tyria = cats([
  ["core", "Core Tyria"],
  ["core.hp", "Hero Points"],
  ["core.vistas", "Vistas"],
  ["core.ore", "Rich Ore Nodes"],
  ["fest", "Festivals", {festival: "halloween"}],
  ["fest.mad", "Mad King", {festival: "halloween"}],
  ["secret", "Secret", {hidden: true}],
  ["sep", "Guides", {separator: true}],
]);
const packs = [{id: "t", name: "Tekkit", cats: tyria, onMap: 12}];
const all = {open: new Set(["t:", "t:core", "t:fest"])};
const row = (rows, key) => rows.find((r) => r.key === key);

test("part_state_from_children", () => {
  const rows = treeRows(packs, {"t:core.ore": false}, false, {}, all);
  assert.strictEqual(row(rows, "t:core.ore").state, "off");
  assert.strictEqual(row(rows, "t:core.hp").state, "on");
  assert.strictEqual(row(rows, "t:core").state, "part");
  assert.strictEqual(row(rows, "t:").state, "part");
  // a category off by default counts as off; its children follow it
  const d = treeRows([{id: "t", name: "T", cats: cats([["a", "A", {defaultOn: false}], ["a.b", "B"]])}], {}, false, {},
    {open: new Set(["t:", "t:a"])});
  assert.strictEqual(row(d, "t:a").state, "off");
  assert.strictEqual(row(d, "t:a.b").state, "off");
  // hidden categories are never listed; separators are headings
  assert.strictEqual(row(rows, "t:secret"), undefined);
  assert.strictEqual(row(rows, "t:sep").kind, "sep");
  assert.strictEqual(row(rows, "t:core").depth, 1);
  assert.strictEqual(row(rows, "t:core.hp").depth, 2);
});

test("collapsed_rows_hide_children", () => {
  const rows = treeRows(packs, {}, false, {}, {open: new Set(["t:"])});
  assert.ok(row(rows, "t:core"));
  assert.strictEqual(row(rows, "t:core").open, false);
  assert.strictEqual(row(rows, "t:core").hasKids, true);
  assert.strictEqual(row(rows, "t:core.hp"), undefined);
  const closed = treeRows(packs, {}, false, {}, {open: new Set()});
  assert.deepStrictEqual(closed.map((r) => r.key), ["t:"]);
});

test("toggle_parent_flips_subtree", () => {
  const c1 = toggle({}, "t:core", tyria);
  assert.deepStrictEqual(c1, {"t:core": false, "t:core.hp": false, "t:core.vistas": false, "t:core.ore": false});
  const c2 = toggle(c1, "t:core", tyria);
  assert.deepStrictEqual(c2, {"t:core": true, "t:core.hp": true, "t:core.vistas": true, "t:core.ore": true});
  // a part parent turns all on
  const c3 = toggle({"t:core.ore": false}, "t:core", tyria);
  assert.strictEqual(c3["t:core.ore"], true);
  // the input is not changed
  assert.deepStrictEqual(c1["t:core"], false);
  // the pack row ("t:") flips every category, hidden ones included
  const c4 = toggle({}, "t:", tyria);
  assert.strictEqual(c4["t:secret"], false);
  assert.strictEqual(c4["t:core.ore"], false);
  assert.strictEqual(Object.values(c4).every((v) => v === false), true);
});

test("toggle_child_on_under_off_parent_keeps_siblings_off", () => {
  const off = toggle({}, "t:core", tyria);
  const c = toggle(off, "t:core.hp", tyria);
  assert.strictEqual(c["t:core"], true);
  assert.strictEqual(c["t:core.hp"], true);
  assert.strictEqual(c["t:core.vistas"], false);
  assert.strictEqual(c["t:core.ore"], false);
  const rows = treeRows(packs, c, false, {}, all);
  assert.strictEqual(row(rows, "t:core.hp").state, "on");
  assert.strictEqual(row(rows, "t:core.vistas").state, "off");
  assert.strictEqual(row(rows, "t:core").state, "part");
  // same when the parent is off only by default
  const d = cats([["a", "A", {defaultOn: false}], ["a.b", "B"], ["a.c", "C"]]);
  const e = toggle({}, "t:a.b", d);
  assert.deepStrictEqual(e, {"t:a": true, "t:a.b": true, "t:a.c": false});
});

test("map_only_hides_empty", () => {
  const counts = {t: {"core.hp": {i: 3, t: 0}, "core.vistas": {i: 0, t: 2}, "fest.mad": {i: 0, t: 0}}};
  const rows = treeRows(packs, {}, true, counts, all);
  assert.deepStrictEqual(rows.map((r) => r.key), ["t:", "t:core", "t:core.hp", "t:core.vistas"]);
  assert.deepStrictEqual(row(rows, "t:core").count, {i: 3, t: 2});
  assert.deepStrictEqual(row(rows, "t:core.hp").count, {i: 3, t: 0});
  // off, every row shows with its count
  const allRows = treeRows(packs, {}, false, counts, all);
  assert.deepStrictEqual(row(allRows, "t:core.ore").count, {i: 0, t: 0});
  assert.ok(row(allRows, "t:fest"));
  // a pack with nothing on the map keeps its header only
  const none = treeRows(packs, {}, true, {}, all);
  assert.deepStrictEqual(none.map((r) => r.key), ["t:"]);
});

test("off_season_festivals", () => {
  const halloween = Date.UTC(2026, 9, 31);
  const spring = Date.UTC(2026, 4, 1);
  const a = treeRows(packs, {}, false, {}, {open: all.open, now: spring});
  assert.strictEqual(row(a, "t:fest").offSeason, true);
  assert.strictEqual(row(a, "t:fest.mad").offSeason, true);
  assert.strictEqual(row(a, "t:core").offSeason, false);
  const b = treeRows(packs, {}, false, {}, {open: all.open, now: halloween});
  assert.strictEqual(row(b, "t:fest").offSeason, false);
});

test("count_records_by_category", () => {
  const parts = [
    {pois: [{c: "core.hp"}, {c: "core.hp"}, {c: "core.vistas"}], trails: [{c: "core.vistas", f: "x"}]},
    [{c: "core.hp", p: [0, 0, 0]}, {c: "jp", f: "y"}],
    null,
  ];
  assert.deepStrictEqual(countRecords(parts), {"core.hp": {i: 3, t: 0}, "core.vistas": {i: 1, t: 1}, "jp": {i: 0, t: 1}});
});

test("labels", () => {
  assert.strictEqual(countLabel({i: 186, t: 0}), "186");
  assert.strictEqual(countLabel({i: 0, t: 3}), "3 trails");
  assert.strictEqual(countLabel({i: 0, t: 1}), "1 trail");
  assert.strictEqual(countLabel({i: 5, t: 2}), "5 · 2 trails");
  assert.strictEqual(countLabel({i: 0, t: 0}), "");
  assert.strictEqual(countLabel(null), "");
  assert.strictEqual(footerText({map: 50, shown: 470, doneToday: 31}, "Lion's Arch"), "Lion's Arch · 470 shown · 31 done today");
  assert.strictEqual(footerText({map: 50, shown: 0, doneToday: 0}, null), "Map 50 · 0 shown · 0 done today");
  assert.strictEqual(footerText({}, null), "No map · 0 shown · 0 done today");
});

test("built_changes_reload_packs", () => {
  // first sight of a pack counts as a change, so its categories load once it has an index
  let r = builtChanges({}, {packs: {t: {maps: {}, built: 5}, h: {maps: {}}}});
  assert.deepStrictEqual(r.changed.sort(), ["h", "t"]);
  assert.deepStrictEqual(r.next, {t: 5, h: null});
  // nothing new: nothing to reload
  r = builtChanges(r.next, {packs: {t: {maps: {}, built: 5}, h: {maps: {}}}});
  assert.deepStrictEqual(r.changed, []);
  // a reindex (even one finished between two polls) and a first index both show as new `built`
  r = builtChanges(r.next, {packs: {t: {maps: {}, built: 9}, h: {maps: {}, built: 1}}});
  assert.deepStrictEqual(r.changed.sort(), ["h", "t"]);
  // a removed pack drops out; a broken status changes nothing
  r = builtChanges(r.next, {packs: {t: {maps: {}, built: 9}}});
  assert.deepStrictEqual(r.changed, []);
  assert.deepStrictEqual(r.next, {t: 9});
  assert.deepStrictEqual(builtChanges({t: 9}, {}).changed, []);
});

test("theme_rows", () => {
  const rows = themeRows({icons: "gilded", trails: "beacon"});
  assert.deepStrictEqual(rows.map((r) => r.row), ["icons", "trails"]);
  for (const r of rows) {
    assert.deepStrictEqual(r.options.map((o) => o.id), ["beacon", "gilded", "glyph", "pack"]);
    assert.deepStrictEqual(r.options.map((o) => o.label), ["Beacon", "Gilded", "Glyph", "Pack"]);
    assert.strictEqual(r.options[3].img, null);
  }
  assert.deepStrictEqual(rows[0].options.map((o) => o.on), [false, true, false, false]);
  assert.deepStrictEqual(rows[1].options.map((o) => o.on), [true, false, false, false]);
  assert.strictEqual(rows[0].options[1].img, "themes/gilded/waypoint.png");
  assert.strictEqual(rows[1].options[2].img, "themes/glyph/trail.png");
  // Pack is a choice; anything unknown reads as the default
  assert.deepStrictEqual(themeRows({icons: "pack", trails: "nope"}).map((r) => r.options.find((o) => o.on).id), ["pack", "beacon"]);
  assert.deepStrictEqual(themeRows(null).map((r) => r.options.find((o) => o.on).id), ["beacon", "beacon"]);
});
