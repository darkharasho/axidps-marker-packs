// Marker Packs: the theme table, art file names and copying the shipped art into the plugin's
// own files (tested with node). Loaded in a page it sets `markerThemes`; under node it is the
// module's export.
(function (root) {
  "use strict";

  const kinds = typeof module === "object" && module.exports ? require("./kinds.js") : root.markerKinds;

  const THEMES = ["beacon", "gilded", "glyph"];
  const CHOICES = [...THEMES, "pack"];
  // Bump whenever the art changes: the copy in files is made again. ART_DIGEST is the sha256 of
  // every file under themes/ (sorted paths and bytes); a test fails when the art no longer
  // matches it, as the reminder to bump REV and update the digest together.
  const REV = 1;
  const ART_DIGEST = "b8fdc7c9613776ff5fbfd8fa823d45d78a0aee63d8105c7d4275221e4043a0b1";

  const ASSETS = [
    ...kinds.KINDS.map((k) => k + ".png"),
    ...kinds.MODES.map((m) => "badge-" + m + ".png"),
    "trail.png",
    "trail-tint.png",
  ];

  // Copied from dev/art/palette.js (the runtime can't load dev files); a test keeps them equal.
  const TRAIL_COLOUR = {
    beacon: "#f0a032",
    gilded: "#c9a45c",
    glyph: "#4cc3e6",
  };

  const ICON = {base: 1.5, min: 0.75, max: 1.5, minPx: 22, maxPx: 60, maxIconSize: 3};
  // maxPerTrail: badge spots kept per trail file (256 x 30 m is over 7 km of trail).
  const BADGE = {first: 5, every: 30, size: 1, lift: 1, minPx: 18, maxPx: 40, fadeNear: 40, fadeFar: 70, maxPerTrail: 256};

  const path = (theme, file) => "themes/" + theme + "/" + file + ".png";
  const iconPath = (theme, kind) => path(theme, kind);
  const badgePath = (theme, mode) => path(theme, "badge-" + mode);
  const trailPath = (theme, tinted) => path(theme, tinted ? "trail-tint" : "trail");

  // A theme or "pack" (the pack's own images); anything else is the default, Beacon.
  function pick(v) {
    return CHOICES.includes(v) ? v : "beacon";
  }

  function normalize(obj) {
    const o = obj && typeof obj === "object" ? obj : {};
    return {icons: pick(o.icons), trails: pick(o.trails)};
  }

  const STAMP = "themes/stamp.json";
  const TOTAL = THEMES.length * ASSETS.length;

  // Copies the shipped art into the plugin's files unless it is already there at this REV.
  // Resolves true when the files are ready; false on any failure (no stamp is written then).
  async function ensureFiles(files, fetchBytes) {
    try {
      try {
        const s = JSON.parse(await files.read(STAMP, "text"));
        if (s && s.rev === REV && s.n === TOTAL) return true;
      } catch (_) { /* missing or unreadable stamp: copy */ }
      for (const theme of THEMES) {
        for (const a of ASSETS) {
          const p = "themes/" + theme + "/" + a;
          await files.write(p, await fetchBytes(p));
        }
      }
      await files.write(STAMP, JSON.stringify({rev: REV, n: TOTAL}));
      return true;
    } catch (e) {
      if (typeof console === "object") {
        console.warn("markers: couldn't copy the theme art; pack images are used:", e && e.message ? e.message : e);
      }
      return false;
    }
  }

  const api = {THEMES, CHOICES, REV, ART_DIGEST, ASSETS, TRAIL_COLOUR, ICON, BADGE, iconPath, badgePath, trailPath, normalize, ensureFiles};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerThemes = api;
})(typeof window === "object" ? window : this);
