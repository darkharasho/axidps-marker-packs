// Marker Packs: build the world layer payload (pure, tested with node).
// Turns the indexed markers of one map into the `world.layer(...).set` payload.
// Loaded in a page it sets `markerLayer`; under node it is the module's export.
(function (root) {
  "use strict";

  const filters = typeof module === "object" && module.exports ? require("./filters.js") : root.markerFilters;
  const behavior = typeof module === "object" && module.exports ? require("./behavior.js") : root.markerBehavior;

  const themes = typeof module === "object" && module.exports ? require("./themes.js") : root.markerThemes;

  const MAX_ICONS = 32768;
  const MAX_TRAILS = 2048;
  const INCH = 0.0254;
  const ICON_METRES = 2;
  const TRAIL_METRES = 0.5;

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const truthy = (v) => v === "1" || (typeof v === "string" && v.trim().toLowerCase() === "true");

  // The host takes every number as a 32-bit float and rejects the whole set for one that isn't
  // finite there, so anything past f32's range counts as absent.
  const F32_MAX = 3.4028234663852886e38;
  const f32 = (n) => Number.isFinite(n) && Math.abs(n) <= F32_MAX;

  // A number from an attribute that fits an f32, or null when absent, not a number or too big.
  function num(a, k) {
    if (!has(a, k)) return null;
    const s = String(a[k]).trim();
    if (s === "") return null;
    const n = Number(s);
    return f32(n) ? n : null;
  }

  // Where an icon is drawn: the marker's position lifted by its heightOffset; null when that
  // doesn't fit an f32 (the marker is then left out, not the whole layer).
  function iconPos(poi) {
    const p = poi.p;
    if (!Array.isArray(p) || p.length < 3 || !p.slice(0, 3).every(f32)) return null;
    const lift = num(poi.a || {}, "heightoffset");
    const pos = [p[0], p[1] + (lift === null ? 1.5 : lift), p[2]];
    return f32(pos[1]) ? pos : null;
  }

  const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{8})$/i;
  // "rrggbb" -> "#rrggbb"; "aarrggbb" -> "#rrggbbaa"; anything else -> null.
  function colour(a) {
    if (!has(a, "color") || typeof a.color !== "string") return null;
    const m = HEX.exec(a.color.trim());
    if (!m) return null;
    const h = m[1].toLowerCase();
    return h.length === 6 ? "#" + h : "#" + h.slice(2) + h.slice(0, 2);
  }

  // Shared fields of icons and trails: alpha, color, fades.
  function common(a, out) {
    const alpha = num(a, "alpha");
    if (alpha !== null && alpha >= 0 && alpha <= 1) out.alpha = alpha;
    const c = colour(a);
    if (c !== null) out.color = c;
    if (has(a, "canfade") && String(a.canfade).trim() === "0") {
      out.fadeNear = -1;
      out.fadeFar = -1;
    } else {
      // 0 or less is no fade: a fadeFar of 0 would otherwise cut the marker off at 0 m.
      const near = num(a, "fadenear");
      const far = num(a, "fadefar");
      if (near !== null) out.fadeNear = near <= 0 ? -1 : near * INCH;
      if (far !== null) out.fadeFar = far <= 0 ? -1 : far * INCH;
    }
  }

  // [x, y, z] degrees when any rotation attribute is given, else null (camera-facing).
  // A bare `rotate` is a list "x,y,z" or, as one number, a turn about y.
  function rotation(a) {
    let r = null;
    if (has(a, "rotate")) {
      const parts = String(a.rotate).split(",").map((s) => Number(s.trim()));
      if (parts.length === 3 && parts.every(f32)) r = parts;
      else if (parts.length === 1 && f32(parts[0]) && String(a.rotate).trim() !== "") r = [0, parts[0], 0];
    }
    for (const [i, k] of ["rotate-x", "rotate-y", "rotate-z"].entries()) {
      const v = num(a, k);
      if (v !== null) {
        r = r || [0, 0, 0];
        r[i] = v;
      }
    }
    return r;
  }

  // The icon theme's picture replaces the pack's unless the pack turns or enlarges it.
  function themedIcon(poi, a, theme) {
    if (!theme || !theme.icons || theme.icons === "pack" || typeof poi.k !== "string" || poi.k === "") return null;
    if (rotation(a) !== null) return null;
    const size = num(a, "iconsize");
    if (size !== null && size > themes.ICON.maxIconSize) return null;
    const s = size === null ? 1 : size;
    const clamped = Math.min(themes.ICON.max, Math.max(themes.ICON.min, s));
    return {texture: themes.iconPath(theme.icons, poi.k), size: themes.ICON.base * clamped};
  }

  function iconOf(poi, hidden, theme) {
    const a = poi.a || {};
    const out = {id: 0, pos: iconPos(poi)};
    const th = themedIcon(poi, a, theme);
    if (th) {
      out.texture = th.texture;
      out.size = th.size;
      out.minSize = themes.ICON.minPx;
      out.maxSize = themes.ICON.maxPx;
      common(a, out);
      delete out.color;
      if (hidden) out.hidden = true;
      return out;
    }
    if (typeof a.iconfile === "string" && a.iconfile !== "") out.texture = a.iconfile;
    const size = num(a, "iconsize");
    const s = size === null ? 1 : size;
    if (s > 0 && f32(s * ICON_METRES)) out.size = s * ICON_METRES;
    const minSize = num(a, "minsize");
    out.minSize = minSize !== null && minSize >= 0 ? minSize : 5;
    const maxSize = num(a, "maxsize");
    out.maxSize = maxSize !== null && maxSize >= 0 ? maxSize : 2048;
    common(a, out);
    const rot = rotation(a);
    if (rot) out.rotate = rot;
    if (hidden) out.hidden = true;
    return out;
  }

  function trailOf(t, hidden, theme) {
    const a = t.a || {};
    const out = {id: 0, file: a.traildata};
    const wall = has(a, "iswall") && truthy(String(a.iswall).trim());
    const themed = !!theme && !!theme.trails && theme.trails !== "pack" && t.t === true && !wall;
    if (themed) out.texture = themes.trailPath(theme.trails, colour(a) !== null);
    else if (typeof a.texture === "string" && a.texture !== "") out.texture = a.texture;
    const scale = num(a, "trailscale");
    const w = scale === null ? 1 : scale;
    if (w > 0 && f32(w * TRAIL_METRES)) out.width = w * TRAIL_METRES;
    const anim = num(a, "animspeed");
    if (anim !== null && anim >= 0) out.animSpeed = anim;
    common(a, out);
    if (wall) out.wall = true;
    if (hidden) out.hidden = true;
    return out;
  }

  // Badge positions along a polyline: the first at BADGE.first metres, then every BADGE.every.
  function badgeSpots(pts, max) {
    if (!Array.isArray(pts) || pts.length < 2 || !(max > 0)) return [];
    for (const p of pts) if (!Array.isArray(p) || p.length < 3 || !p.slice(0, 3).every(f32)) return [];
    const spots = [];
    let next = themes.BADGE.first;
    let walked = 0;
    let tries = 0; // every step counts, so a huge segment can't loop on without spots
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (!(len > 0)) continue;
      while (next <= walked + len && tries++ < max) {
        const f = (next - walked) / len;
        const pos = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
        pos[1] += themes.BADGE.lift;
        if (pos.every(f32)) spots.push(pos);
        next += themes.BADGE.every;
      }
      walked += len;
      if (tries >= max) break;
    }
    return spots;
  }

  // Badges come from `spots` (trail file -> spots from badgeSpots, as the engine caches them) or,
  // failing that, from `points` (trail file -> the trail's points).
  function buildLayer({map, entries, off, state, ctx, player, theme, points, spots} = {}) {
    const offSet = off || new Set();
    const st = state || {};
    const filterCtx = ctx && ctx.filter;
    const behaviorCtx = ctx && ctx.behavior;
    const icons = [];
    const trails = [];

    for (const entry of entries || []) {
      const cats = new Map();
      for (const c of entry.cats || []) cats.set(c.path, c);
      const verdict = new Map(); // category path -> out?
      const outCat = (path) => {
        if (verdict.has(path)) return verdict.get(path);
        let out = false;
        const seen = new Set();
        for (let p = path; typeof p === "string" && p !== "" && !seen.has(p); ) {
          seen.add(p);
          const c = cats.get(p);
          if (offSet.has(entry.pack + ":" + p) || (path === p && c && c.hidden)) { out = true; break; }
          if (!c) break;
          p = c.parent;
        }
        verdict.set(path, out);
        return out;
      };
      const keep = (rec) => !outCat(rec.c) && (!filterCtx || filters.passes(rec.a || {}, filterCtx));

      for (const poi of entry.pois || []) {
        if (iconPos(poi) === null) continue;
        if (!keep(poi)) continue;
        icons.push({rec: poi});
      }
      for (const t of entry.trails || []) {
        const a = t.a || {};
        if (typeof a.traildata !== "string" || a.traildata === "") continue;
        if (!keep(t)) continue;
        trails.push({rec: t});
      }
    }

    let dropped = 0;
    let chosen = icons;
    if (icons.length > MAX_ICONS) {
      dropped += icons.length - MAX_ICONS;
      if (Array.isArray(player) && player.length >= 3 && player.slice(0, 3).every(Number.isFinite)) {
        const [px, py, pz] = player;
        const d = icons.map((it, i) => {
          const p = it.rec.p;
          return {i, d: (p[0] - px) ** 2 + (p[1] - py) ** 2 + (p[2] - pz) ** 2};
        });
        d.sort((x, y) => x.d - y.d || x.i - y.i);
        const keepIdx = d.slice(0, MAX_ICONS).map((x) => x.i).sort((x, y) => x - y);
        chosen = keepIdx.map((i) => icons[i]);
      } else {
        chosen = icons.slice(0, MAX_ICONS);
      }
    }
    let chosenTrails = trails;
    if (trails.length > MAX_TRAILS) {
      dropped += trails.length - MAX_TRAILS;
      chosenTrails = trails.slice(0, MAX_TRAILS);
    }

    const ids = new Map();
    let n = 0;
    const hiddenOf = (rec) => !!behaviorCtx && behavior.isHidden(rec.a || {}, st[rec.g], behaviorCtx);
    const outIcons = chosen.map(({rec}) => {
      const o = iconOf(rec, hiddenOf(rec), theme);
      o.id = ++n;
      ids.set(o.id, rec.g);
      return o;
    });
    const outTrails = chosenTrails.map(({rec}) => {
      const o = trailOf(rec, hiddenOf(rec), theme);
      o.id = ++n;
      ids.set(o.id, rec.g);
      return o;
    });

    // Travel badges come last and only fill what the real markers leave of the icon limit.
    const badges = new Set();
    if (theme && theme.trails && theme.trails !== "pack" && (spots || points)) {
      let room = MAX_ICONS - outIcons.length;
      for (const {rec} of chosenTrails) {
        if (room <= 0) break;
        if (typeof rec.m !== "string" || rec.m === "") continue;
        const file = rec.f !== undefined ? rec.f : (rec.a || {}).traildata;
        const pre = spots && spots.get(file);
        const along = Array.isArray(pre) ? pre.slice(0, room) : points ? badgeSpots(points.get(file), room) : [];
        const hidden = hiddenOf(rec);
        for (const pos of along) {
          room--;
          const b = {id: ++n, pos, texture: themes.badgePath(theme.trails, rec.m), size: themes.BADGE.size,
            minSize: themes.BADGE.minPx, maxSize: themes.BADGE.maxPx,
            fadeNear: themes.BADGE.fadeNear, fadeFar: themes.BADGE.fadeFar};
          if (hidden) b.hidden = true;
          ids.set(b.id, rec.g);
          badges.add(b.id);
          outIcons.push(b);
        }
      }
    }

    // `badges`: the ids of the travel badges among the icons (decoration, not markers).
    return {payload: {map, icons: outIcons, trails: outTrails}, dropped, ids, badges};
  }

  const api = {buildLayer, badgeSpots, MAX_ICONS, MAX_TRAILS, INCH, ICON_METRES, TRAIL_METRES};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerLayer = api;
})(typeof window === "object" ? window : this);
