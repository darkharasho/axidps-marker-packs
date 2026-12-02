// The shared symbol set: one SVG fragment per kind and per travel mode, theme-neutral.
//
// Grid: a 96x96 live area centred in a 128x128 canvas (16..112), centre (64,64). Keylines for
// equal optical size: circle 76 across (stroke centre), square 64, landscape 84x60, portrait
// 60x84; pointed shapes (diamond, triangle, star) may reach the live-area edge.
//
// Stroke system: fragments carry no stroke width, colour or caps. The frame wraps them in
// symbolGroup(), which sets stroke="currentColor", round caps and joins and one stroke width
// (8 at 128 by default), so every symbol in a theme has the same weight. Parts that must be solid
// to read at 22 px use fill="currentColor" (keeping the stroke, which rounds their corners);
// tiny dots use stroke="none".
"use strict";

const KINDS = ["waypoint", "vista", "heropoint", "poi", "heart", "jump", "chest", "gathering",
  "fishing", "dig", "mount", "glide", "checkpoint", "start", "finish", "fight", "collectible",
  "interact", "info", "vendor", "direction"];
const MODES = ["foot", "mount", "glide", "jp"];

const F = 'fill="currentColor"';
const DOT = 'fill="currentColor" stroke="none"';

// Five-point star centred at (cx, cy).
function star(cx, cy, R, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const d = i % 2 ? r : R;
    pts.push((cx + d * Math.cos(a)).toFixed(2) + " " + (cy + d * Math.sin(a)).toFixed(2));
  }
  return "M" + pts.join(" L") + " Z";
}

// One sword pointing up-right with its hilt at the lower left; mirror for the pair. The blade is
// solid (no stroke) so two crossed blades stay two shapes at 22 px.
function sword() {
  const tip = [106, 22], guard = [42, 86];
  const d = [-Math.SQRT1_2, Math.SQRT1_2], n = [Math.SQRT1_2, Math.SQRT1_2];
  const at = (p, u, v) => [p[0] + d[0] * u + n[0] * v, p[1] + d[1] * u + n[1] * v];
  const pt = (p) => p[0].toFixed(2) + " " + p[1].toFixed(2);
  const w = 8;
  const blade = [tip, at(tip, 16, w), at(guard, 0, w), at(guard, 0, -w), at(tip, 14, -w)];
  return `<path d="M${blade.map(pt).join(" L")} Z" ${DOT}/>` +
    `<path d="M${pt(at(guard, 0, -15))} L${pt(at(guard, 0, 15))}"/>` +
    `<path d="M${pt(guard)} L${pt(at(guard, 14, 0))}"/>` +
    `<circle cx="${at(guard, 22, 0)[0].toFixed(2)}" cy="${at(guard, 22, 0)[1].toFixed(2)}" r="8.5" ${DOT}/>`;
}
const SWORD = sword();

// Glider: a broad swept wing over a hanging pilot. The wing is solid (it is one bar, as heavy as
// a stroke pair), the hang line stroked, the pilot a solid dot well clear of the wing.
const GLIDER = `<path d="M14 60 L64 38 L114 60 L64 52 Z" ${F}/>` +
  '<path d="M64 54 V80"/>' +
  `<circle cx="64" cy="94" r="12" ${DOT}/>`;

// Horseshoe: a U whose arms bow out and turn back in to flat heels, with nail holes (so it is
// neither a magnet nor a ring).
const HORSESHOE = '<path d="M31 22 C17 48 18 106 64 108 C110 106 111 48 97 22 L79 22 C87 44 88 86 64 86 ' +
  `C40 86 41 44 49 22 Z"/><g ${DOT}><circle cx="33" cy="52" r="3.6"/><circle cx="35" cy="74" r="3.6"/>` +
  '<circle cx="95" cy="52" r="3.6"/><circle cx="93" cy="74" r="3.6"/></g>';

const KIND_SYMBOL = {
  // Rhombus with a solid core: a fixed point you can travel to.
  waypoint: `<path d="M64 21 L107 64 L64 107 L21 64 Z"/><path d="M64 50 L78 64 L64 78 L50 64 Z" ${F}/>`,
  // Eye with a solid pupil.
  vista: `<path d="M16 64 C34 34 94 34 112 64 C94 94 34 94 16 64 Z"/><circle cx="64" cy="64" r="11" ${F}/>`,
  // Hexagon with an upward chevron (a skill gained).
  heropoint: '<path d="M64 19 L103 41.5 L103 86.5 L64 109 L25 86.5 L25 41.5 Z"/><path d="M46 74 L64 56 L82 74"/>',
  // Location pin with a hollow centre.
  poi: `<path d="M64 110 C52 96 32 76 32 52 A32 32 0 1 1 96 52 C96 76 76 96 64 110 Z"/><circle cx="64" cy="52" r="11" ${F}/>`,
  heart: '<path d="M64 104 C46 92 20 74 20 48 C20 32 31 22 45 22 C54 22 60 27 64 35 C68 27 74 22 83 22 C97 22 108 32 108 48 C108 74 82 92 64 104 Z"/>',
  // Arrow springing up off a ledge.
  jump: '<path d="M64 88 V26"/><path d="M40 50 L64 26 L88 50"/><path d="M30 106 H98"/>',
  // Domed chest with a lid seam and a solid lock plate.
  chest: `<path d="M23 100 V48 C23 37 31 30 42 30 H86 C97 30 105 37 105 48 V100 Z"/><path d="M23 60 H105"/><rect x="55" y="52" width="18" height="20" rx="3" ${F}/>`,
  // Leaf with a stem and midrib.
  gathering: '<path d="M36 92 C30 56 58 26 104 24 C104 70 74 98 36 92 Z"/><path d="M22 106 L76 52"/>',
  fishing: `<path d="M16 64 C32 38 68 36 88 58 L108 42 V86 L88 70 C68 92 32 90 16 64 Z"/><circle cx="38" cy="60" r="6" ${DOT}/>`,
  // Spade, upright: a T grip, shaft and solid blade keep their silhouette at 22 px.
  dig: '<path d="M47 18 H81"/><path d="M64 18 V58"/>' +
    `<path d="M41 58 H87 V77 C87 93 77 103 64 109 C51 103 41 93 41 77 Z" ${F}/>`,
  // Generic horseshoe: any mount.
  mount: HORSESHOE,
  // Paraglider canopy with lines.
  glide: GLIDER,
  // Swallowtail flag.
  checkpoint: '<path d="M32 110 V18"/><path d="M32 22 H102 L88 44 L102 66 H32"/>',
  // Play triangle, nudged right so its centre of mass sits on the centre.
  start: '<path d="M45 25 L103 64 L45 103 Z"/>',
  // Checkered flag. The `counter` shape is invisible unless a theme fills it (Glyph's halo
  // does, to give the open checks a dark ground).
  finish: '<path class="counter" d="M28 18 H108 V82 H28 Z" fill="none" stroke="none"/>' +
    `<path d="M28 18 H54 V50 H28 Z M80 18 H108 V50 H80 Z M54 50 H80 V82 H54 Z" ${DOT}/>` +
    '<path d="M28 110 V18"/><path d="M28 18 H108 V82 H28"/>',
  // Crossed swords.
  fight: `${SWORD}<g transform="matrix(-1 0 0 1 128 0)">${SWORD}</g>`,
  collectible: `<path d="${star(64, 67, 49, 22)}"/>`,
  // A key cap: "press to use".
  interact: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M42 24 H86 A18 18 0 0 1 104 42 V86 A18 18 0 0 1 86 104 H42 A18 18 0 0 1 24 86 V42 A18 18 0 0 1 42 24 Z ' +
    'M51 38 V90 H64 V69 H78 V58 H64 V50 H82 V38 Z"/>',
  info: `<circle cx="64" cy="64" r="38"/><circle cx="64" cy="44" r="6.5" ${DOT}/><path d="M64 62.5 V86"/>`,
  // Shopping bag.
  vendor: '<path d="M31 48 H97 L101 104 H27 Z"/><path d="M50 60 V40 C50 30 56 24 64 24 C72 24 78 30 78 40 V60"/>',
  // Solid navigation arrowhead (heading), unlike jump's stroked arrow.
  direction: `<path d="M64 20 L99 104 L64 86 L29 104 Z" ${F}/>`,
};

const MODE_SYMBOL = {
  // Two boot prints, walking up-right.
  foot: `<g ${DOT}><ellipse cx="44" cy="66" rx="14" ry="21" transform="rotate(-12 44 66)"/>` +
    '<ellipse cx="50" cy="102" rx="10" ry="10"/>' +
    '<ellipse cx="84" cy="34" rx="14" ry="21" transform="rotate(-12 84 34)"/>' +
    '<ellipse cx="88" cy="70" rx="10" ry="10"/></g>',
  mount: HORSESHOE,
  glide: GLIDER,
  // Puzzle piece: jumping puzzle.
  jp: '<path d="M24 42 H50 A14 14 0 1 1 74 42 H96 V64 A14 14 0 1 1 96 88 V110 H24 Z" transform="translate(-6 -4)"/>',
};

// Wraps a fragment in the stroke system. `width` is in the fragment's 128 space.
function symbolGroup(fragment, width) {
  return `<g fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" ` +
    `stroke-linejoin="round">${fragment}</g>`;
}

module.exports = {KINDS, MODES, KIND_SYMBOL, MODE_SYMBOL, symbolGroup};
