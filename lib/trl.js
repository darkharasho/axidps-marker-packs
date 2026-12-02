// Marker Packs: reads the header of a TacO `.trl` trail file (pure, tested with node).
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

  const api = {trlMap};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerTrl = api;
})(typeof window === "object" ? window : this);
