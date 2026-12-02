// Marker Packs: marker filters (pure, tested with node).
// Decides whether a marker shows for the current character, mount, date and achievements.
// Loaded in a page it sets `markerFilters`; under node it is the module's export.
(function (root) {
  "use strict";

  // Recurring yearly windows as "MM-DD..MM-DD" (UTC, inclusive); a window may wrap the new year.
  const FESTIVALS = {
    halloween: "10-15..11-05",
    wintersday: "12-10..01-05",
    lunarnewyear: "01-20..02-20",
    superadventurefestival: "03-25..04-20",
    dragonbash: "06-10..07-10",
    festivalofthefourwinds: "07-10..08-20",
  };

  // By MumbleLink index; 0 (on foot) and unknown indexes have no name.
  const MOUNTS = {1: "jackal", 2: "griffon", 3: "springer", 4: "skimmer", 5: "raptor",
    6: "rollerbeetle", 7: "warclaw", 8: "skyscale", 9: "skiff", 10: "siegeturtle"};

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const md = (s) => {
    const [m, d] = s.split("-");
    return Number(m) * 100 + Number(d);
  };

  function inSeason(name, now) {
    const key = String(name).trim().toLowerCase();
    if (!has(FESTIVALS, key)) return false;
    const [from, to] = FESTIVALS[key].split("..").map(md);
    const t = new Date(now);
    const cur = (t.getUTCMonth() + 1) * 100 + t.getUTCDate();
    return from <= to ? cur >= from && cur <= to : cur >= from || cur <= to;
  }

  const list = (v) => String(v).split(",").map((s) => s.trim().toLowerCase()).filter((s) => s !== "");

  function makeContext({build, game, race, achievements, now} = {}) {
    const profession = build && typeof build.profession === "string" && build.profession !== ""
      ? build.profession.trim().toLowerCase() : null;
    const specs = build && Array.isArray(build.specializations)
      ? new Set(build.specializations.filter((s) => s && s.id != null).map((s) => String(s.id))) : null;
    const m = game && typeof game.mount === "number" ? game.mount : null;
    return {
      profession,
      specs,
      race: typeof race === "string" && race.trim() !== "" ? race.trim().toLowerCase() : null,
      // null: the mount is unknown; "": on foot
      mount: m === null ? null : (has(MOUNTS, m) ? MOUNTS[m] : ""),
      achievements: achievements instanceof Map ? achievements : null,
      now: typeof now === "number" ? now : Date.now(),
    };
  }

  const wholeNumber = (v) => (/^\s*\d+\s*$/.test(String(v)) ? Number(v) : null);

  function passes(attrs, ctx) {
    const a = attrs || {};
    const given = (k) => has(a, k) && typeof a[k] === "string" && list(a[k]).length > 0;
    if (given("profession") && ctx.profession !== null && !list(a.profession).includes(ctx.profession)) return false;
    if (given("specialization") && ctx.specs !== null && !list(a.specialization).some((s) => ctx.specs.has(s))) return false;
    if (given("race") && ctx.race !== null && !list(a.race).includes(ctx.race)) return false;
    if (given("mount") && ctx.mount !== null && !list(a.mount).includes(ctx.mount)) return false;
    if (given("festival") && !list(a.festival).some((f) => inSeason(f, ctx.now))) return false;
    if (ctx.achievements) {
      const id = has(a, "achievementid") ? wholeNumber(a.achievementid) : null;
      if (id !== null) {
        const e = ctx.achievements.get(id);
        if (e && e.done) return false;
        const bit = has(a, "achievementbit") ? wholeNumber(a.achievementbit) : null;
        if (e && bit !== null && e.bits && e.bits.has(bit)) return false;
      }
    }
    return true;
  }

  const api = {makeContext, passes, inSeason, FESTIVALS, MOUNTS};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerFilters = api;
})(typeof window === "object" ? window : this);
