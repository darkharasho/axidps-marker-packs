// Marker Packs: looks at an image in a pack (size, SHA-1, fully transparent) for the indexer.
// `allClear` is pure and tested with node; `makeProbe` only works in the page.
// Loaded in a page it sets `markerProbe`; under node it is the module's export.
(function (root) {
  "use strict";

  // Images with more pixels than this are never read back, and are not taken as blank.
  const MAX_PIXELS = 262144;

  // True when every pixel's alpha is 0.
  function allClear(rgba) {
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 0) return false;
    return true;
  }

  const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

  // Returns probe(path) -> Promise<{w, h, blank, hash} | null>; null is "unknown" (not a PNG, unreadable).
  function makeProbe() {
    return async function probe(path) {
      const res = await fetch("/_files/" + String(path).split("/").map(encodeURIComponent).join("/"));
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      if (bytes.length < 24 || sig.some((b, i) => bytes[i] !== b)) return null;
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const w = dv.getUint32(16);
      const h = dv.getUint32(20);
      const hash = hex(await crypto.subtle.digest("SHA-1", bytes));
      let blank = false;
      if (w > 0 && h > 0 && w * h <= MAX_PIXELS) {
        const bmp = await createImageBitmap(new Blob([bytes], {type: "image/png"}));
        try {
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", {willReadFrequently: true});
          ctx.drawImage(bmp, 0, 0);
          blank = allClear(ctx.getImageData(0, 0, w, h).data);
        } finally {
          if (bmp.close) bmp.close();
        }
      }
      return {w, h, blank, hash};
    };
  }

  const api = {allClear, makeProbe};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerProbe = api;
})(typeof window === "object" ? window : this);
