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

  // The browser's pieces; `makeProbe` takes replacements (for node tests).
  function browserDeps() {
    return {
      fetch: (url) => fetch(url),
      subtle: typeof crypto === "object" && crypto && crypto.subtle ? crypto.subtle : null,
      // decode(bytes, w, h) -> RGBA bytes
      async decode(bytes, w, h) {
        const bmp = await createImageBitmap(new Blob([bytes], {type: "image/png"}));
        try {
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", {willReadFrequently: true});
          ctx.drawImage(bmp, 0, 0);
          return ctx.getImageData(0, 0, w, h).data;
        } finally {
          if (bmp.close) bmp.close();
        }
      },
    };
  }

  // Returns probe(path) -> Promise<{w, h, blank, hash} | null>; null is "unknown" (not a PNG, unreadable).
  // Each part can fail alone: no SHA-1 gives hash null, a failed decode gives blank false (the
  // size is kept, so a tiny image still counts as blank by size).
  function makeProbe(deps) {
    const d = Object.assign(browserDeps(), deps || {});
    return async function probe(path) {
      const res = await d.fetch("/_files/" + String(path).split("/").map(encodeURIComponent).join("/"));
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      if (bytes.length < 24 || sig.some((b, i) => bytes[i] !== b)) return null;
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const w = dv.getUint32(16);
      const h = dv.getUint32(20);
      let hash = null;
      try {
        if (d.subtle) hash = hex(await d.subtle.digest("SHA-1", bytes));
      } catch (_) { hash = null; }
      let blank = false;
      if (w > 0 && h > 0 && w * h <= MAX_PIXELS) {
        try {
          blank = allClear(await d.decode(bytes, w, h));
        } catch (_) { blank = false; }
      }
      return {w, h, blank, hash};
    };
  }

  const api = {allClear, makeProbe};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerProbe = api;
})(typeof window === "object" ? window : this);
