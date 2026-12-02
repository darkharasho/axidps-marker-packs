"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const kinds = require("./kinds.js");
const symbols = require("../dev/art/symbols.js");

test("kinds and modes match the art", () => {
  assert.deepEqual(kinds.KINDS, symbols.KINDS);
  assert.deepEqual(kinds.MODES, symbols.MODES);
  assert.deepEqual(kinds.OVERRIDES, {});
});

test("nameText", () => {
  assert.equal(kinds.nameText("Data\\Icons/Way-Point__A.b.PNG"), "way point a b");
});

test("kindOfName", () => {
  const t = {
    "Data/Icons/waypoint.png": "waypoint", "tw_hp.png": "heropoint", "speed_mushroom.png": null,
    "mushroom.png": "gathering", "jp_start.png": "start", "chest-ore.png": "chest", "more_info.png": "info",
    "blank.png": null, "Fishing_Hole.png": "fishing", "griffon.png": "mount", "updraft.png": "glide",
    "arrow_up.png": "direction",
    "chest_armor.png": null, "heart_of_thorns.png": null, "jp_end.png": "finish", "end.png": null, "poison.png": null,
    "jump_pad.png": "jump", "boss.png": "fight", "dig_spot.png": "dig", "x.png": null, "tw_number5.png": null, "Numbers/4.png": null, "tw_gatheringnodes_mithril_signs_teleport03.png": null, "waypoint-teleport.png": "waypoint", "buried_treasure.png": null, "tw_jp_chest.png": "chest", "tw_startsign_heropoints.png": "start",
  };
  for (const [k, v] of Object.entries(t)) assert.equal(kinds.kindOfName(k), v, k);
});

test("place names and Ruling 7 and 8 names", () => {
  assert.equal(kinds.kindOf({file: "x1.png", leaf: "Heart of the Mists"}), null);
  assert.equal(kinds.kindOf({file: "x1.png", leaf: "Mount Maelstrom"}), null);
  assert.equal(kinds.kindOf({file: "x1.png", leaf: "Beetle Races"}), null);
  assert.equal(kinds.kindOf({file: "beetle.png"}), "mount");
  assert.equal(kinds.kindOf({file: "mount.png"}), "mount");
  assert.equal(kinds.kindOf({file: "renown_heart_empty.png"}), "heart");
  const t = {"exaltedchest.png": "chest", "tradecache.png": "chest", "crystallizedsupplycache.png": "chest",
    "dragoncrystalnode.png": "gathering", "amberore.png": "gathering", "salvagevendor.png": "vendor",
    "treasurehunter.png": null, "sunkentreasurehunter.png": null, "shore.png": null, "core.png": null,
    "chest_armor.png": null, "tw_sab_x_jumponspot.png": "jump", "empty.png": null, "number5.png": null,
    "signs_teleport.png": null, "blank.png": null};
  for (const [k, v] of Object.entries(t)) assert.equal(kinds.kindOfName(k), v, k);
});

test("kindOf", () => {
  assert.equal(kinds.kindOf({file: "x1.png", leaf: "vistas"}), "vista");
  assert.equal(kinds.kindOf({file: "x1.png", leaf: "misc", parent: "Chests"}), "chest");
  assert.equal(kinds.kindOf({file: "waypoint.png", leaf: "vistas"}), "waypoint");
  assert.equal(kinds.kindOf({file: "speed_mushroom.png", leaf: "Mushrooms"}), null);
  assert.equal(kinds.kindOf({}), null);
  assert.equal(kinds.kindOf({file: "Numbers/4.png", leaf: "lanterns"}), null);
  assert.equal(kinds.kindOf({leaf: "Vistas"}), "vista");
});

test("trailMode", () => {
  const t = [
    [{texture: "tw_trail_foot.png"}, "foot"],
    [{texture: "tw_trail_mc_barefoot.png"}, "foot"],
    [{texture: "tw_trail_mc_griffon.png"}, "glide"],
    [{texture: "tw_trail_gtrek.png"}, "glide"],
    [{texture: "tw_trail_jp.png"}, "jp"],
    [{texture: "tw_trail_gathering.png", leaf: "jumping puzzle"}, null],
    [{texture: "trail.png", leaf: "Raptor route"}, "mount"],
    [{texture: "trail.png", leaf: "Raptor", parent: "Gliding"}, null],
    [{texture: "trail.png"}, null],
    [{texture: "trail.png", leaf: "misc", parent: "Gliding"}, "glide"],
    [{texture: "mount_griffon.png"}, "glide"], [{texture: "mount_raptor_griffon.png"}, null],
    [{}, null],
    [{texture: "trail.png", leaf: "Mining", parent: "Raptor"}, null],
    [{texture: "tw_trail_foot.png", leaf: "Ore"}, null],
    [{texture: "trail.png", leaf: "Mount Maelstrom"}, null],
    [{texture: "trail.png", leaf: "Foraging"}, null],
  ];
  for (const [i, v] of t) assert.equal(kinds.trailMode(i), v, JSON.stringify(i));
});

test("isDirectionTexture", () => {
  for (const n of ["arrow.png", "tw_trail_foot.png", "dash-line.png"]) assert.equal(kinds.isDirectionTexture(n), true, n);
  for (const n of ["fire_trail.png", "glow_path.png", "water.png", "campfire_trail.png", "bluefire.png", ""]) assert.equal(kinds.isDirectionTexture(n), false, n);
  // an invisible or trigger texture is never a direction texture, whatever else it says
  for (const n of ["Invisible_path.png", "blank_trail.png", "transparent-line.png", "hidden_route.png", "trigger_path.png", "nothing_arrow.png"]) {
    assert.equal(kinds.isDirectionTexture(n), false, n);
  }
});
