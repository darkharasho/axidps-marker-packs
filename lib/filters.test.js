const test = require("node:test");
const assert = require("node:assert");
const {makeContext, passes, inSeason} = require("./filters.js");

const at = (s) => Date.parse(s + "T12:00:00Z");
const guardian = {profession: "Guardian", specializations: [{id: 27, traits: []}, {id: 46, traits: []}]};

test("profession_and_spec", () => {
  const ctx = makeContext({build: guardian, game: null, race: null, achievements: null, now: at("2026-05-01")});
  assert.ok(passes({profession: "guardian,warrior"}, ctx));
  assert.ok(passes({profession: " Guardian "}, ctx));
  assert.ok(!passes({profession: "thief"}, ctx));
  assert.ok(passes({specialization: "27"}, ctx));
  assert.ok(passes({specialization: "1, 46"}, ctx));
  assert.ok(!passes({specialization: "5"}, ctx));
  assert.ok(!passes({race: "asura"}, makeContext({build: guardian, race: "Human", now: 0})));
  assert.ok(passes({race: "asura,human"}, makeContext({build: guardian, race: "Human", now: 0})));
});

test("unknown_values_pass", () => {
  const ctx = makeContext({build: null, game: null, race: null, achievements: null, now: at("2026-05-01")});
  assert.ok(passes({profession: "thief", specialization: "5", race: "asura", mount: "skyscale"}, ctx));
  assert.ok(passes({}, ctx));
  assert.ok(passes(undefined, ctx));
  const nullProf = makeContext({build: {profession: null, specializations: []}, now: 0});
  assert.ok(passes({profession: "thief"}, nullProf));
});

test("festival_window_wraps_new_year", () => {
  const w = (d) => makeContext({now: at(d)});
  assert.ok(passes({festival: "wintersday"}, w("2027-01-03")));
  assert.ok(!passes({festival: "wintersday"}, w("2027-01-06")));
  assert.ok(passes({festival: "wintersday"}, w("2026-12-10")));
  assert.ok(!passes({festival: "wintersday"}, w("2026-12-09")));
  assert.ok(passes({festival: "Halloween, wintersday"}, w("2026-10-31")));
  assert.ok(!passes({festival: "nonsense"}, w("2026-10-31")));
  assert.ok(inSeason("dragonbash", at("2026-07-10")) && inSeason("festivalofthefourwinds", at("2026-07-10")));
});

test("mount_names", () => {
  const m = (n) => makeContext({game: {mount: n}, now: 0});
  assert.ok(passes({mount: "Skyscale"}, m(8)));
  assert.ok(!passes({mount: "Skyscale"}, m(0)));
  assert.ok(!passes({mount: "skyscale"}, m(5)));
  assert.ok(passes({mount: "skyscale,raptor"}, m(5)));
  assert.ok(passes({mount: "skyscale"}, m(null)));
  assert.ok(passes({mount: "skyscale"}, makeContext({game: {mount: null}, now: 0})));
});

test("achievement_done_and_bit", () => {
  const ach = new Map([[123, {done: true, bits: new Set()}], [200, {done: false, bits: new Set([4])}]]);
  const ctx = makeContext({achievements: ach, now: 0});
  assert.ok(!passes({achievementid: "123"}, ctx));
  assert.ok(passes({achievementid: "200"}, ctx));
  assert.ok(!passes({achievementid: "200", achievementbit: "4"}, ctx));
  assert.ok(passes({achievementid: "200", achievementbit: "5"}, ctx));
  assert.ok(passes({achievementid: "999"}, ctx));
  assert.ok(passes({achievementid: "abc"}, ctx));
  assert.ok(passes({achievementid: "200", achievementbit: "x"}, ctx));
  assert.ok(passes({achievementid: "123"}, makeContext({achievements: null, now: 0})));
});
