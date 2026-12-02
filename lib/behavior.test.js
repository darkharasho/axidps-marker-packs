const test = require("node:test");
const assert = require("node:assert");
const {isHidden, trigger, nextDaily, nextWeekly, prune} = require("./behavior.js");

const T = (s) => Date.parse(s);
const ctx = (now, extra) => Object.assign({now, mapEnteredAt: 0, shard: 1, character: "A"}, extra);

test("daily_reset_at_midnight_utc", () => {
  const attrs = {behavior: "2"};
  const rec = {t: T("2026-12-02T23:59:59Z")};
  assert.ok(isHidden(attrs, rec, ctx(T("2026-12-02T23:59:59.999Z"))));
  assert.ok(!isHidden(attrs, rec, ctx(T("2026-12-03T00:00:00Z"))));
  assert.strictEqual(nextDaily(T("2026-12-02T23:59:59Z")), T("2026-12-03T00:00:00Z"));
  assert.strictEqual(nextDaily(T("2026-12-03T00:00:00Z")), T("2026-12-04T00:00:00Z"));
});

test("weekly_monday_0730", () => {
  const attrs = {behavior: "101"};
  // 2026-12-07 is a Monday.
  const early = {t: T("2026-12-07T07:29:00Z")};
  assert.ok(isHidden(attrs, early, ctx(T("2026-12-07T07:29:30Z"))));
  assert.ok(!isHidden(attrs, early, ctx(T("2026-12-07T07:30:00Z"))));
  const late = {t: T("2026-12-07T07:31:00Z")};
  assert.ok(isHidden(attrs, late, ctx(T("2026-12-14T07:29:59Z"))));
  assert.ok(!isHidden(attrs, late, ctx(T("2026-12-14T07:30:00Z"))));
  assert.strictEqual(nextWeekly(T("2026-12-07T07:31:00Z")), T("2026-12-14T07:30:00Z"));
});

test("reset_offset_shifts_daily", () => {
  const attrs = {behavior: "2", resetoffset: "3600"};
  const rec = {t: T("2026-12-02T12:00:00Z")};
  assert.ok(isHidden(attrs, rec, ctx(T("2026-12-03T00:59:59Z"))));
  assert.ok(!isHidden(attrs, rec, ctx(T("2026-12-03T01:00:00Z"))));
  // Before today's shifted reset, the previous day's reset still applies.
  assert.strictEqual(nextDaily(T("2026-12-03T00:30:00Z"), 3600), T("2026-12-03T01:00:00Z"));
  assert.strictEqual(nextWeekly(T("2026-12-07T07:31:00Z"), -60), T("2026-12-14T07:29:00Z"));
});

test("once_per_instance", () => {
  const attrs = {behavior: "6"};
  const rec = trigger(attrs, ctx(1000, {shard: 7}));
  assert.deepStrictEqual(rec, {t: 1000, shard: 7, char: "A"});
  assert.ok(isHidden(attrs, rec, ctx(2000, {shard: 7})));
  assert.ok(!isHidden(attrs, rec, ctx(2000, {shard: 9})));
});

test("daily_per_character", () => {
  const attrs = {behavior: "7"};
  const rec = trigger(attrs, ctx(T("2026-12-02T10:00:00Z"), {character: "A"}));
  const now = T("2026-12-02T11:00:00Z");
  assert.ok(isHidden(attrs, rec, ctx(now, {character: "A"})));
  assert.ok(!isHidden(attrs, rec, ctx(now, {character: "B"})));
  assert.ok(!isHidden(attrs, rec, ctx(T("2026-12-03T00:00:00Z"), {character: "A"})));
});

test("invert_shows_only_after_trigger", () => {
  const attrs = {behavior: "3", invertbehavior: "1"};
  assert.ok(isHidden(attrs, undefined, ctx(5)));
  const rec = trigger(attrs, ctx(5));
  assert.ok(!isHidden(attrs, rec, ctx(10)));
  assert.ok(isHidden({behavior: "3", invertbehavior: "true"}, undefined, ctx(5)));
  assert.ok(!isHidden({behavior: "3"}, undefined, ctx(5)));
  // Daily inverted: shows after the trigger, hides again at the reset.
  const d = {behavior: "2", invertbehavior: "1"};
  const r = {t: T("2026-12-02T10:00:00Z")};
  assert.ok(!isHidden(d, r, ctx(T("2026-12-02T20:00:00Z"))));
  assert.ok(isHidden(d, r, ctx(T("2026-12-03T00:00:00Z"))));
});

test("map_change_reappears", () => {
  for (const b of ["1", "5"]) {
    const attrs = {behavior: b};
    const rec = {t: 1000};
    assert.ok(isHidden(attrs, rec, ctx(2000, {mapEnteredAt: 500})));
    assert.ok(isHidden(attrs, rec, ctx(2000, {mapEnteredAt: 1000})));
    assert.ok(!isHidden(attrs, rec, ctx(2000, {mapEnteredAt: 1001})));
  }
});

test("timed_forever_and_never", () => {
  const rec = {t: 1000};
  assert.ok(isHidden({behavior: "4", resetlength: "3600"}, rec, ctx(1000 + 3599999)));
  assert.ok(!isHidden({behavior: "4", resetlength: "3600"}, rec, ctx(1000 + 3600000)));
  assert.ok(!isHidden({behavior: "4"}, rec, ctx(1001)));
  assert.ok(!isHidden({behavior: "4", resetlength: "soon"}, rec, ctx(1001)));
  assert.ok(isHidden({behavior: "3"}, rec, ctx(1e15)));
  assert.ok(!isHidden({behavior: "0"}, rec, ctx(1001)));
  assert.ok(!isHidden({behavior: "abc"}, rec, ctx(1001)));
  assert.ok(!isHidden({}, undefined, ctx(1001)));
  assert.strictEqual(trigger({behavior: "0"}, ctx(1)), null);
  assert.strictEqual(trigger({}, ctx(1)), null);
});

test("prune_keeps_records_that_matter", () => {
  const now = T("2026-12-03T12:00:00Z");
  const old = {t: T("2026-12-02T10:00:00Z")};
  const state = {inv3: {t: 1}, invDaily: old, daily: old, hid: {t: 1}, other: old};
  const attrs = {
    inv3: {behavior: "3", invertbehavior: "1"},
    invDaily: {behavior: "2", invertbehavior: "1"},
    daily: {behavior: "2"},
    hid: {behavior: "3"},
  };
  const out = prune(state, attrs, ctx(now));
  assert.deepStrictEqual(Object.keys(out).sort(), ["hid", "inv3", "other"]);
  assert.notStrictEqual(out, state);
  assert.strictEqual(Object.keys(state).length, 5);
});

test("behavior7_needs_a_character", () => {
  const attrs = {behavior: "7"};
  const now = T("2026-12-02T11:00:00Z");
  const t = T("2026-12-02T10:00:00Z");
  assert.ok(!isHidden(attrs, {t}, ctx(now, {character: undefined})));
  assert.ok(!isHidden(attrs, {t, char: ""}, ctx(now, {character: ""})));
});

test("inverted_zero_and_missing_shard", () => {
  assert.ok(!isHidden({behavior: "0", invertbehavior: "1"}, undefined, ctx(1)));
  assert.ok(!isHidden({behavior: "6"}, {t: 1}, ctx(2, {shard: undefined})));
});
