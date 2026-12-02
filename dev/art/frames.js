// Theme frames: frame(theme, kind, colour, symbolSvg) returns a full 128x128 SVG document with
// the symbol (a fragment from symbols.js, drawn on the 96 grid centred in 128) placed in the
// theme's plate. Light comes from the top left in every theme; shadows fall to the bottom right.
"use strict";

const {symbolGroup} = require("./symbols.js");
const {lighten, darken, onDark} = require("./palette.js");

const r2 = (v) => Math.round(v * 100) / 100;

// ---------- Beacon: a coloured pin with a white symbol in its round head ----------

const PIN = {cx: 64, cy: 53, R: 47, tipY: 122};
// Symbol: 96 grid scaled into the head; its stroke is thickened so the final line is ~6.4 px at
// 128 (about 1.1 px at 22) instead of thinning with the scale.
const BEACON_SYMBOL = {scale: 0.64, stroke: 10};

function pinPath(inset) {
  const {cx, cy, tipY} = PIN;
  const R = PIN.R - inset;
  const ty = tipY - inset * 1.6;
  const phi = 32 * Math.PI / 180; // where the sides leave the head, below the horizontal
  const sx = R * Math.cos(phi), sy = cy + R * Math.sin(phi);
  // Sides: leave the circle along its tangent, then bow in to a narrow, slightly rounded tip.
  const t = [-Math.sin(phi), Math.cos(phi)];
  const k1 = R * 0.42, k2 = (ty - sy) * 0.42;
  const tipW = 2.2, tipH = 3.4;
  const right = `C${r2(cx + sx + t[0] * k1)} ${r2(sy + t[1] * k1)} ${r2(cx + tipW + 3)} ${r2(ty - tipH - k2)} ${r2(cx + tipW)} ${r2(ty - tipH)}`;
  const tip = `Q${cx} ${ty} ${r2(cx - tipW)} ${r2(ty - tipH)}`;
  const left = `C${r2(cx - tipW - 3)} ${r2(ty - tipH - k2)} ${r2(cx - sx - t[0] * k1)} ${r2(sy + t[1] * k1)} ${r2(cx - sx)} ${r2(sy)}`;
  const arc = `A${r2(R)} ${r2(R)} 0 1 1 ${r2(cx + sx)} ${r2(sy)}`;
  return `M${r2(cx + sx)} ${r2(sy)} ${right} ${tip} ${left} ${arc} Z`;
}

function beacon(colour, symbolSvg) {
  const {cx, cy, tipY} = PIN;
  const s = BEACON_SYMBOL.scale;
  const rim = darken(colour, 0.32);
  const pin = pinPath(1.5); // the 3 px rim is centred on this path, so it stays inside PIN
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
<defs>
  <linearGradient id="fill" x1="0.15" y1="0" x2="0.85" y2="1">
    <stop offset="0" stop-color="${lighten(colour, 0.16)}"/>
    <stop offset="0.55" stop-color="${colour}"/>
    <stop offset="1" stop-color="${darken(colour, 0.14)}"/>
  </linearGradient>
  <radialGradient id="shine" cx="0.32" cy="0.22" r="0.5">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.42"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter>
  <filter id="ground" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="1.6"/></filter>
  <filter id="glyph" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="1.1"/><feOffset dx="0.8" dy="1.4"/>
    <feComponentTransfer><feFuncA type="linear" slope="0.38"/></feComponentTransfer>
    <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <clipPath id="pin"><path d="${pin}"/></clipPath>
</defs>
<ellipse cx="${cx + 1.5}" cy="${tipY + 1.2}" rx="11" ry="3" fill="#000" opacity="0.38" filter="url(#ground)"/>
<path d="${pin}" transform="translate(2 3)" fill="#000" opacity="0.32" filter="url(#soft)"/>
<path d="${pin}" fill="url(#fill)"/>
<g clip-path="url(#pin)"><ellipse cx="${cx - 14}" cy="${cy - 22}" rx="40" ry="30" fill="url(#shine)"/></g>
<path d="${pin}" fill="none" stroke="${rim}" stroke-width="3" stroke-linejoin="round"/>
<g color="#ffffff" filter="url(#glyph)" transform="translate(${cx} ${cy}) scale(${s}) translate(-64 -64)">${symbolGroup(symbolSvg, BEACON_SYMBOL.stroke)}</g>
</svg>
`;
}

// ---------- Gilded: a dark medallion with a gold rim, matching the plugin's Gilded windows ----------

// Disc centred a touch up-left of the canvas centre, so the bottom-right shadow stays on canvas.
// The ring sits just inside the rim (2.6 wide, inner edge at R42.2).
const MEDAL = {cx: 63, cy: 63, R: 53, rim: 5, ring: 43.5};
// 84% of Beacon's symbol scale: the largest that keeps every symbol inside the ring with a clear
// gap (the widest, finish, reaches R~37.4; the ring's inner edge is at R42.2). The stroke is
// derived so the final line equals Beacon's (scale x stroke = 6.4 px at 128).
const BEACON_LINE = BEACON_SYMBOL.scale * BEACON_SYMBOL.stroke;
const GILDED_SCALE = BEACON_SYMBOL.scale * 0.84;
const GILDED_SYMBOL = {scale: GILDED_SCALE, stroke: BEACON_LINE / GILDED_SCALE};
const GOLD = {hi: "#c9a45c", lo: "#8a6d36"};
const FIELD = {hi: "#2a2118", lo: "#120e0a"};
const IVORY = "#efe6d2";

function gilded(colour, symbolSvg) {
  const {cx, cy, R, rim, ring} = MEDAL;
  const s = GILDED_SYMBOL.scale;
  const inner = R - rim;
  const accent = onDark(colour);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
<defs>
  <linearGradient id="gold" x1="0.2" y1="0.1" x2="0.8" y2="0.9">
    <stop offset="0" stop-color="${GOLD.hi}"/>
    <stop offset="1" stop-color="${GOLD.lo}"/>
  </linearGradient>
  <linearGradient id="bevel" x1="0.2" y1="0.1" x2="0.8" y2="0.9">
    <stop offset="0" stop-color="#fff4d6" stop-opacity="0.75"/>
    <stop offset="0.45" stop-color="#fff4d6" stop-opacity="0"/>
  </linearGradient>
  <radialGradient id="field" cx="0.42" cy="0.38" r="0.62">
    <stop offset="0" stop-color="${FIELD.hi}"/>
    <stop offset="1" stop-color="${FIELD.lo}"/>
  </radialGradient>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter>
  <filter id="glyph" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="1"/><feOffset dx="0.8" dy="1.2"/>
    <feComponentTransfer><feFuncA type="linear" slope="0.6"/></feComponentTransfer>
    <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>
<circle cx="${cx}" cy="${cy}" r="${R}" transform="translate(2 3)" fill="#000" opacity="0.34" filter="url(#soft)"/>
<circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#gold)"/>
<circle cx="${cx}" cy="${cy}" r="${R - 0.6}" fill="none" stroke="url(#bevel)" stroke-width="1.2"/>
<circle cx="${cx}" cy="${cy}" r="${R - 0.4}" fill="none" stroke="#2a1d0c" stroke-opacity="0.55" stroke-width="0.8"/>
<circle cx="${cx}" cy="${cy}" r="${inner}" fill="url(#field)"/>
<circle cx="${cx}" cy="${cy}" r="${inner + 0.4}" fill="none" stroke="#0b0805" stroke-opacity="0.7" stroke-width="0.9"/>
<circle cx="${cx}" cy="${cy}" r="${ring}" fill="none" stroke="${accent}" stroke-width="2.6"/>
<g color="${IVORY}" filter="url(#glyph)" transform="translate(${cx} ${cy}) scale(${s.toFixed(4)}) translate(-64 -64)">${symbolGroup(symbolSvg, r2(GILDED_SYMBOL.stroke))}</g>
</svg>
`;
}

// ---------- Glyph: the bare symbol in the kind colour, over a dark halo ----------

// Full 96 grid, 10 px stroke at 128, 3 px halo each side (so the halo is 16 wide).
const GLYPH = {stroke: 10, halo: 3, haloColour: "#0b0b0b", haloOpacity: 0.7};

function glyph(colour, symbolSvg) {
  const c = onDark(colour);
  const sym = symbolGroup(symbolSvg, GLYPH.stroke);
  const haloW = GLYPH.stroke + 2 * GLYPH.halo;
  // The halo copy strokes every part, solid ones included (their own stroke="none" is overridden
  // by the stylesheet), so dots and blades get the same 3 px edge as the lines. A symbol's
  // invisible `counter` shape is filled by the halo only: it gives the flag a dark ground, so
  // finish reads as a checker on any scene.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
<style>.halo * { stroke: currentColor; stroke-width: ${haloW}px; } .halo .counter { fill: currentColor; }</style>
<defs>
  <linearGradient id="ink" x1="0.15" y1="0.1" x2="0.85" y2="0.9">
    <stop offset="0" stop-color="${lighten(c, 0.2)}"/>
    <stop offset="0.55" stop-color="${c}"/>
    <stop offset="1" stop-color="${c}"/>
  </linearGradient>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2"/></filter>
  <filter id="feather" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="0.7"/></filter>
  <mask id="sym" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128"><g color="#ffffff">${sym}</g></mask>
</defs>
<g class="halo" color="#000" opacity="0.18" transform="translate(1.2 2)" filter="url(#soft)">${sym}</g>
<g opacity="${GLYPH.haloOpacity}"><g class="halo" color="${GLYPH.haloColour}" filter="url(#feather)">${sym}</g></g>
<rect width="128" height="128" fill="url(#ink)" mask="url(#sym)"/>
</svg>
`;
}

const BUILDERS = {beacon, gilded, glyph};
const THEMES = Object.keys(BUILDERS);

function frame(theme, kind, colour, symbolSvg) {
  const b = BUILDERS[theme];
  if (!b) throw new Error("unknown theme: " + theme);
  return b(colour, symbolSvg);
}

module.exports = {THEMES, frame};
