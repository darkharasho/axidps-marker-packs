// Kind colours shared by every theme (Beacon pin fill, Glyph stroke, Gilded inner ring), plus
// small colour helpers for frames. Colours are mid-tones chosen so a white symbol on them and
// the colour itself on a dark scene both read.
"use strict";

const KIND_COLOUR = {
  waypoint: "#2f7fd6",
  vista: "#8a5bd8",
  heropoint: "#10a39a",
  poi: "#e07b1f",
  heart: "#d8457a",
  jump: "#1fa8d4",
  chest: "#b9803a",
  gathering: "#5aa83a",
  fishing: "#2a84a8",
  dig: "#8f6a4c",
  mount: "#c8562c",
  glide: "#6a9fe6",
  checkpoint: "#d99b14",
  start: "#22a06b",
  finish: "#566170",
  fight: "#d23a35",
  collectible: "#b94fc0",
  interact: "#7e7f92",
  info: "#5866d6",
  vendor: "#8c9a2f",
  direction: "#3a70a8",
};

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hex(c) {
  return "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

// mix(a, b, t): t=0 gives a, t=1 gives b.
function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return hex(x.map((v, i) => v + (y[i] - v) * t));
}

const lighten = (c, t) => mix(c, "#ffffff", t);
const darken = (c, t) => mix(c, "#000000", t);

module.exports = {KIND_COLOUR, mix, lighten, darken, rgb};
