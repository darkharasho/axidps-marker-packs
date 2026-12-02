// Marker Packs: marker behaviors (pure, tested with node).
// Decides whether a triggered marker stays hidden, and what to remember when it is triggered.
// Loaded in a page it sets `markerBehavior`; under node it is the module's export.
(function (root) {
  "use strict";

  const DAY = 86400000;
  const WEEK = 7 * DAY;
  // 1970-01-01 was a Thursday, so the first Monday 07:30 UTC is day 4 plus 7.5 hours.
  const WEEK_BASE = 4 * DAY + 7.5 * 3600000;

  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)$/;
  const num = (v) => {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v !== "string" || !NUM.test(v.trim())) return null;
    return Number(v.trim());
  };

  // First reset moment strictly after t (ms), for resets every `period` from `base`, shifted by offsetS.
  function nextReset(t, base, period, offsetS) {
    const off = (num(offsetS) || 0) * 1000;
    return base + off + (Math.floor((t - off - base) / period) + 1) * period;
  }
  const nextDaily = (t, offsetS) => nextReset(t, 0, DAY, offsetS);
  const nextWeekly = (t, offsetS) => nextReset(t, WEEK_BASE, WEEK, offsetS);

  function behaviorOf(attrs) {
    const n = num(attrs && attrs.behavior);
    return n !== null && Number.isInteger(n) ? n : 0;
  }
  function inverted(attrs) {
    const v = attrs && attrs.invertbehavior;
    if (v === undefined || v === null) return false;
    const s = String(v).trim().toLowerCase();
    return s === "1" || s === "true";
  }
  const offsetOf = (attrs) => num(attrs && attrs.resetoffset) || 0;

  // Whether the plain (not inverted) rule hides the marker, given a stored record.
  function ruleHides(b, attrs, rec, ctx) {
    const t = rec.t;
    switch (b) {
      case 1:
      case 5:
        return !(ctx.mapEnteredAt > t);
      case 2:
        return ctx.now < nextDaily(t, offsetOf(attrs));
      case 3:
        return true;
      case 4: {
        const len = num(attrs.resetlength);
        if (len === null || len < 0) return false;
        return ctx.now < t + len * 1000;
      }
      case 6:
        return rec.shard !== undefined && ctx.shard === rec.shard;
      case 7:
        return typeof rec.char === "string" && rec.char !== "" && rec.char === ctx.character && ctx.now < nextDaily(t, offsetOf(attrs));
      case 101:
        return ctx.now < nextWeekly(t, offsetOf(attrs));
      default:
        return false;
    }
  }

  function isHidden(attrs, rec, ctx) {
    const b = behaviorOf(attrs);
    if (b === 0) return false;
    const inv = inverted(attrs);
    // Never triggered: nothing hides it, so an inverted marker is hidden until it is triggered.
    if (!rec || !Number.isFinite(rec.t)) return inv;
    const hides = ruleHides(b, attrs || {}, rec, ctx || {});
    return inv ? !hides : hides;
  }

  function trigger(attrs, ctx) {
    if (behaviorOf(attrs) === 0) return null;
    const rec = {t: ctx.now};
    if (ctx.shard !== undefined && ctx.shard !== null) rec.shard = ctx.shard;
    if (ctx.character !== undefined && ctx.character !== null) rec.char = ctx.character;
    return rec;
  }

  // Keeps a record only while it changes the outcome; records for guids we have no attributes for
  // (other maps) are kept untouched.
  function prune(state, attrsByGuid, ctx) {
    const out = {};
    for (const guid of Object.keys(state || {})) {
      const attrs = attrsByGuid && attrsByGuid[guid];
      if (!attrs || isHidden(attrs, state[guid], ctx) !== isHidden(attrs, null, ctx)) out[guid] = state[guid];
    }
    return out;
  }

  const api = {isHidden, trigger, nextDaily, nextWeekly, prune};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.markerBehavior = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
