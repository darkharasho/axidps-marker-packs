// Theme frames: frame(theme, kind, colour, symbolSvg) returns a full 128x128 SVG document with
// the symbol (a fragment from symbols.js, drawn on the 96 grid centred in 128) placed in the
// theme's plate. Light comes from the top left in every theme; shadows fall to the bottom right.
"use strict";

const {symbolGroup} = require("./symbols.js");
const {lighten, darken} = require("./palette.js");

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

function beacon(kind, colour, symbolSvg) {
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

const BUILDERS = {beacon};
const THEMES = Object.keys(BUILDERS);

function frame(theme, kind, colour, symbolSvg) {
  const b = BUILDERS[theme];
  if (!b) throw new Error("unknown theme: " + theme);
  return b(kind, colour, symbolSvg);
}

module.exports = {THEMES, frame};
