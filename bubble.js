// Marker Packs: the pop-up page. It runs the engine (world layer, triggers, indexing) whether it is
// shown or not, and shows itself as the info bubble when a marker near you has something to say.
"use strict";

(function () {
  const sdk = window.axidps;
  // Needs world layers and file storage; an older axidps gets nothing from this page.
  if (!sdk || !sdk.world || typeof sdk.world.layer !== "function" || typeof sdk.files !== "object" || !sdk.files) return;
  if (!window.markerEngine) return;

  const title = document.getElementById("title");
  const text = document.getElementById("text");
  const hint = document.getElementById("hint");
  const canShow = !!sdk.window && typeof sdk.window.show === "function";
  let shown = false;

  function put(el, s) {
    const v = s || "";
    if (el.textContent !== v) el.textContent = v;
    el.hidden = v === "";
  }

  function draw(b) {
    if (!b) {
      if (shown && canShow) sdk.window.hide();
      shown = false;
      return;
    }
    put(title, b.title);
    put(text, b.text);
    put(hint, b.hint);
    if (!shown && canShow) sdk.window.show();
    shown = true;
  }

  const gw2 = {
    token: () => (typeof sdk.gw2api === "object" && sdk.gw2api && typeof sdk.gw2api.token === "function"
      ? sdk.gw2api.token() : Promise.resolve({token: null, error: "no gw2api"})),
    fetch: (url) => fetch(url),
  };

  const engine = new window.markerEngine.Engine({
    files: sdk.files,
    layer: sdk.world.layer("markers"),
    gw2,
    now: () => Date.now(),
    show: draw,
    probe: window.markerProbe ? window.markerProbe.makeProbe() : undefined,
    // The shipped theme art, copied into the plugin's files at start (world textures come from there).
    fetchBytes: (p) => fetch(p).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }),
  });

  const quiet = (p) => {
    if (p && typeof p.catch === "function") p.catch((e) => console.warn("markers:", e && e.message ? e.message : e));
  };
  sdk.on("game", (g) => quiet(engine.onGame(g)));
  sdk.on("build", (b) => quiet(engine.onBuild(b)));
  sdk.on("position", (p) => engine.onPosition(p));
  sdk.on("hotkey", (h) => engine.onHotkey(h));

  let busy = false;
  setInterval(() => {
    if (busy) return;
    busy = true;
    engine.tick().catch((e) => console.warn("markers:", e && e.message ? e.message : e)).then(() => { busy = false; });
  }, 500);
})();
