// Marker Packs: reads the header and points of a TacO `.trl` trail file (pure, tested with node).
// Layout, little-endian: int32 version at 0, int32 map id at 4.
// Loaded in a page it sets `markerTrl`; under node it is the module's export.
(function (root) {
  "use strict";

  function trlMap(bytes) {
    if (!bytes || bytes.byteLength < 8) return null;
    const view = ArrayBuffer.isView(bytes)
      ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : new DataView(bytes);
    return view.getInt32(4, true);
  }

  // The trail's points: float32 little-endian triples after the 8-byte header. A trailing partial
  // triple is ignored and points that aren't finite are dropped.
  function trlPoints(bytes) {
    if (!bytes || bytes.byteLength < 8) return [];
    const view = ArrayBuffer.isView(bytes)
      ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : new DataView(bytes);
    const out = [];
    for (let o = 8; o + 12 <= view.byteLength; o += 12) {
      const p = [view.getFloat32(o, true), view.getFloat32(o + 4, true), view.getFloat32(o + 8, true)];
      if (p.every(Number.isFinite)) out.push(p);
    }
    return out;
  }

  const api = {trlMap, trlPoints};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerTrl = api;
})(typeof window === "object" ? window : this);
